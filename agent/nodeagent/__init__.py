"""Node agent: the small program baked into every cloud GPU machine image (plan S4, S6, S7).

It proves the machine is what was ordered (health gate), mounts the user's drive, restores the app's
settings, starts the app for streaming, reports live readings, and holds a short lease from the control
plane. If the lease cannot be renewed, it saves the app, flushes the drive and shuts the machine down.
"""
from .agent import Agent, Command  # noqa: F401
