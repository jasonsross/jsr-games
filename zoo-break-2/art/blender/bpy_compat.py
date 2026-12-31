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


def shade_smooth_by_angle(angle):
    """Smooth-shade the selected objects, keeping edges sharper than `angle` radians."""
    import bpy

    if bpy.app.version >= (4, 1, 0):
        bpy.ops.object.shade_smooth_by_angle(angle=angle)
    else:
        bpy.ops.object.shade_smooth(use_auto_smooth=True, auto_smooth_angle=angle)
