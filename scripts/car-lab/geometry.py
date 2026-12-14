"""Shared Blender checks in local meters. Check the skin before adding trim."""
def check_skin(body, length, track):
    if max(v.co.z for v in body.data.vertices) > length * .30:
        raise ValueError("Boolean cutter left outside the skin")
    if len(body.data.polygons) < 250:
        raise ValueError("Collapsed body after boolean operation")
    xs = [v.co.x for v in body.data.vertices]
    if max(xs)-min(xs) < .92*length or body.dimensions.y < .92*track:
        raise ValueError("Body no longer spans its chassis")

def rotate_part(obj, angle, axis='Z', pivot=None):
    from mathutils import Matrix, Vector
    origin = (obj.matrix_world @ (sum((Vector(v) for v in obj.bound_box), Vector()) / 8)
              if pivot is None else Vector(pivot))
    obj.matrix_world = Matrix.Translation(origin) @ Matrix.Rotation(angle,4,axis) @ Matrix.Translation(-origin) @ obj.matrix_world
    return obj
