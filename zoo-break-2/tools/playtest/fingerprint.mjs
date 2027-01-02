/** One line that changes if anything in the level moves, appears or changes shape: compare it before and after tidying code. */
export default async function ({ run }) {
  console.log(JSON.stringify(await run(() => {
    const { scene, game } = window.__LEVEL__;
    window.__LEVEL__.still = true;
    game.restart();
    scene.updateMatrixWorld(true);
    let h = 7;
    const add = (v) => (h = (Math.imul(h, 31) + Math.round(v * 1000)) | 0);
    const all = [];
    let [meshes, points] = [0, 0];
    scene.traverse((o) => {
      h = 7;
      // What moves by itself depends on how long loading took.
      let moves = false;
      for (let p = o; p; p = p.parent) if (p === game.watchers.group || o.isBone || o.isLight) moves = true;
      if (moves) return;
      for (const v of o.matrixWorld.elements) add(v);
      if (o.geometry) {
        meshes++;
        const a = o.geometry.attributes.position;
        points += a.count;
        add(a.count);
        for (let i = 0; i < a.count; i += 37) add(a.getX(i) + a.getY(i) * 2 + a.getZ(i) * 3);
        if (o.instanceMatrix) for (const v of o.places ?? o.instanceMatrix.array) add(v);
      }
      all.push(h);
    });
    h = 7;
    for (let x = -game.ground.halfX; x < game.ground.halfX; x += 0.31) for (let z = -game.ground.halfZ; z < game.ground.halfZ; z += 0.31) { add(game.ground.height(x, z)); add(+game.ground.isClear(x, z, 0.45)); }
    const ground = h;
    h = 7;
    for (const v of game.scenery.cover.image.data) add(v / 1000);
    const cover = h;
    h = 7;
    all.sort((a, b) => a - b).forEach((v) => add(v / 1000));
    return { things: all.length, meshes, points, shapes: h, ground, cover, animals: game.watchers.all.length };
  })));
}
