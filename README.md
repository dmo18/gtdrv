# Blender fleet rebuild review

Last run: claude/project-thread-5nund4 at b12ec80eaebd73fba7454d79cac84514100b696a, https://github.com/dmo18/gtdrv/actions/runs/50955810756

## muscle (inputs 2b7e1488e801027f)
- redtail: 18824 triangles, 268 KB packed, dims vs spec {"length":0.4,"bodyWidth":1.9,"height":-0.7,"mirrorOverhangM":0.007}

## pickup (inputs 6014a94ad9ab4427)
- fieldhand: 16596 triangles, 246 KB packed, dims vs spec {"length":-0.2,"bodyWidth":2.8,"height":-0.3,"mirrorOverhangM":0.027}

## sedan (inputs b78dd8efeb7aaa47)
- brigham: 17336 triangles, 253 KB packed, dims vs spec {"length":1.2,"bodyWidth":2.2,"height":0,"mirrorOverhangM":0.085}

## sports (inputs 9c7ae7c73a914aaf)
- kestrel: 16748 triangles, 241 KB packed, dims vs spec {"length":0.3,"bodyWidth":1.7,"height":-1.7,"mirrorOverhangM":0}

## suv (inputs 2e592909b7cfc54d)
- tallgrass: 21140 triangles, 315 KB packed, dims vs spec {"length":0.4,"bodyWidth":3.3,"height":14.1,"mirrorOverhangM":0.011}, CHECKS: bodyWidth differs from the spec by 3.3%; height differs from the spec by 14.1%
- sandpiper: 19646 triangles, 293 KB packed, dims vs spec {"length":0.1,"bodyWidth":3.6,"height":2.2,"mirrorOverhangM":0.021}, CHECKS: bodyWidth differs from the spec by 3.6%

## van (inputs 0591abfa561b4d88)
- cartway: 19290 triangles, 291 KB packed, dims vs spec {"length":-0.1,"bodyWidth":0.8,"height":0,"mirrorOverhangM":0.067}

