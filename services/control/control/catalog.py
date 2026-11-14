"""The application catalog. Prices and GPU classes are placeholders until the provider spike gives real costs."""

CATEGORIES = ["3D Design", "Game Development", "Video Production", "Visual Effects", "Graphic Design", "Custom Applications"]


def _app(id, name, category, description, version=None, requires=None, gpu_class=None, rate=None, status="planned"):
    return {"id": id, "name": name, "category": category, "description": description, "version": version,
            "requires": requires, "gpu_class": gpu_class, "rate_paise_per_hour": rate, "status": status}


APPS = [
    _app("blender", "Blender", "3D Design", "Modelling, animation, sculpting and Cycles rendering.", "4.2", "16 GB GPU", "gpu-16", 6000, "available"),
    _app("resolve", "DaVinci Resolve", "Video Production", "Editing, colour grading, effects and audio post.", "19", "24 GB GPU", "gpu-24", 7500, "available"),
    _app("unreal", "Unreal Engine", "Game Development", "Real-time 3D engine and editor.", "5.4", "24 GB GPU", rate=9500, status="soon"),
    _app("maya", "Maya", "3D Design", "Character animation and modelling."),
    _app("c4d", "Cinema 4D", "3D Design", "Motion graphics and 3D design."),
    _app("unity", "Unity", "Game Development", "Cross-platform game engine."),
    _app("premiere", "Premiere Pro", "Video Production", "Timeline video editing."),
    _app("houdini", "Houdini", "Visual Effects", "Procedural effects and simulation."),
    _app("aftereffects", "After Effects", "Visual Effects", "Motion design and compositing."),
    _app("nuke", "Nuke", "Visual Effects", "Node-based compositing."),
    _app("photoshop", "Photoshop", "Graphic Design", "Image editing and compositing."),
    _app("substance", "Substance 3D Painter", "Graphic Design", "Texture painting for 3D assets."),
]
APP_BY_ID = {a["id"]: a for a in APPS}
