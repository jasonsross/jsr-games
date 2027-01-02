"""Small helpers for API differences between Blender versions."""


def action_fcurves(action):
    """Every animation curve in an action. Blender 5 moved them into layers."""
    if hasattr(action, "fcurves"):
        return list(action.fcurves)
    return [
        fc
        for layer in action.layers
        for strip in layer.strips
        for bag in strip.channelbags
        for fc in bag.fcurves
    ]
