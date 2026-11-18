"""AWS EC2 GPU machines in Mumbai (plan B3 names AWS Mumbai as the known-working control provider).

Switch on with CONTROL_PROVIDERS=aws and:
  CONTROL_AWS_NODE_AMI    the node image (images/ builds it: drivers, virtual display, Sunshine, apps, agent)
  CONTROL_AWS_SUBNET      optional subnet id; the default VPC is used otherwise
  CONTROL_PUBLIC_URL      the control plane address the agent reports to
Machines get their own security group with no inbound rule until the connection broker opens the
stream ports to the user's address. A machine that powers itself off (dead-man lease) is terminated,
so it stops costing money even if the control plane is gone.
"""
import json
import secrets
import time

STREAM_PORTS = [("tcp", 47984, 47984), ("tcp", 47989, 47989), ("tcp", 48010, 48010), ("udp", 47998, 48000), ("udp", 48010, 48010)]
INSTANCE = {"gpu-16": "g4dn.xlarge", "gpu-24": "g5.xlarge"}  # NVIDIA T4 16 GB, A10G 24 GB
# shortcut: placeholder prices until the week-1 spike measures the real Windows GPU cost in Mumbai.
PRICE = {"gpu-16": 9000, "gpu-24": 13000}


class AwsProvider:
    name = "aws"
    latency_ms = 20

    def __init__(self, region, ami, control_url, subnet=None, ec2=None):
        self.region, self.ami, self.control_url, self.subnet = region, ami, control_url, subnet
        if ec2 is None:
            import boto3
            ec2 = boto3.client("ec2", region_name=region)
        self.ec2 = ec2

    def capacity(self, gpu_class):
        return gpu_class in INSTANCE

    def price_paise_per_hour(self, gpu_class):
        return PRICE[gpu_class]

    def _vpc(self):
        if self.subnet:
            return self.ec2.describe_subnets(SubnetIds=[self.subnet])["Subnets"][0]["VpcId"]
        return self.ec2.describe_vpcs(Filters=[{"Name": "isDefault", "Values": ["true"]}])["Vpcs"][0]["VpcId"]

    def create_node(self, name, gpu_class, bootstrap):
        sg = self.ec2.create_security_group(GroupName=f"node-{name}-{int(time.time())}", Description="stream ports for one session",
                                            VpcId=self._vpc())["GroupId"]
        boot = {"control_url": self.control_url, "token": bootstrap["token"], "sunshine_password": secrets.token_urlsafe(18), "drive_letter": "Z"}
        user_data = ("<powershell>\nNew-Item -ItemType Directory -Force C:\\ProgramData\\nodeagent | Out-Null\n"
                     f"Set-Content -Path C:\\ProgramData\\nodeagent\\boot.json -Value '{json.dumps(boot)}'\n"
                     "Start-ScheduledTask -TaskName nodeagent\n</powershell>")
        args = {"ImageId": self.ami, "InstanceType": INSTANCE[gpu_class], "MinCount": 1, "MaxCount": 1, "UserData": user_data,
                "InstanceInitiatedShutdownBehavior": "terminate", "SecurityGroupIds": [sg],
                "TagSpecifications": [{"ResourceType": "instance", "Tags": [{"Key": "Name", "Value": name}, {"Key": "role", "Value": "node"}]}]}
        if self.subnet:
            args["SubnetId"] = self.subnet
        return self.ec2.run_instances(**args)["Instances"][0]["InstanceId"]

    def _instance(self, node_id):
        try:
            r = self.ec2.describe_instances(InstanceIds=[node_id])
        except Exception:
            return None
        found = [i for res in r["Reservations"] for i in res["Instances"]]
        return found[0] if found else None

    def status(self, node_id):
        i = self._instance(node_id)
        if not i or i["State"]["Name"] in ("shutting-down", "terminated"):
            return {"state": "gone", "address": None}
        state = {"pending": "provisioning", "running": "running"}.get(i["State"]["Name"], "failed")
        return {"state": state, "address": i.get("PublicIpAddress") if state == "running" else None}

    def allow_stream(self, node_id, ip):
        i = self._instance(node_id)
        if not i:
            return
        sg = i["SecurityGroups"][0]["GroupId"]
        current = self.ec2.describe_security_groups(GroupIds=[sg])["SecurityGroups"][0]["IpPermissions"]
        if current:
            self.ec2.revoke_security_group_ingress(GroupId=sg, IpPermissions=current)
        self.ec2.authorize_security_group_ingress(GroupId=sg, IpPermissions=[
            {"IpProtocol": proto, "FromPort": lo, "ToPort": hi, "IpRanges": [{"CidrIp": f"{ip}/32", "Description": "user"}]}
            for proto, lo, hi in STREAM_PORTS])

    def stop_node(self, node_id):
        pass  # the agent saves and flushes when asked; destroy_node then terminates

    def destroy_node(self, node_id):
        # shortcut: the per-machine security group is left behind; sweep groups with no instances in a daily job.
        self.ec2.terminate_instances(InstanceIds=[node_id])

    def list_nodes(self):
        r = self.ec2.describe_instances(Filters=[{"Name": "tag:role", "Values": ["node"]},
                                                 {"Name": "instance-state-name", "Values": ["pending", "running", "stopping", "stopped"]}])
        out = []
        for res in r["Reservations"]:
            for i in res["Instances"]:
                name = next((t["Value"] for t in i.get("Tags", []) if t["Key"] == "Name"), "")
                out.append({"id": i["InstanceId"], "name": name})
        return out
