// Runs inside the page of the game: stages a shot, moves the camera and develops the film.
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { spawnDrones } from '/src/gameplay/enemies/Drone.ts';
import { lookRotationToRef } from '/src/gameplay/mathUtils.ts';
import { chainSeconds } from '/src/vfx/explosions.ts';

import { useVectors } from './shots.mjs';

useVectors(Vector3);

const FRAME = 1 / 60;
/** Share of a frame for which the shutter is open. */
const SHUTTER = 0.55;

/** Adds up pictures of the game as light, not as pixel values, so that bright things leave streaks. */
class Film {
  constructor(source, width, height) {
    this.source = source;
    this.canvas = new OffscreenCanvas(width, height);
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false });
    this.gl = gl;
    gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('EXT_float_blend');
    const vertex = `#version 300 es
      out vec2 uv;
      void main() {
        uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
        gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
      }`;
    this.expose = program(
      gl,
      vertex,
      `#version 300 es
      precision highp float;
      in vec2 uv; out vec4 light; uniform sampler2D picture; uniform float share;
      void main() {
        vec3 c = pow(texture(picture, uv).rgb, vec3(2.2));
        light = vec4(c / (1.06 - c) * share, 1.0);
      }`,
    );
    this.develop = program(
      gl,
      vertex,
      `#version 300 es
      precision highp float;
      in vec2 uv; out vec4 color; uniform sampler2D picture; uniform float seed;
      float dice(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * 0.1031 + seed);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      void main() {
        vec3 h = texture(picture, uv).rgb;
        vec3 c = pow(1.06 * h / (1.0 + h), vec3(1.0 / 2.2));
        color = vec4(c + (dice(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
      }`,
    );
    this.picture = texture(gl);
    this.light = texture(gl);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
    this.target = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.light, 0);
    gl.viewport(0, 0, width, height);
  }

  add(index, count) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    if (index === 0) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.useProgram(this.expose);
    gl.bindTexture(gl.TEXTURE_2D, this.picture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, this.source);
    gl.uniform1f(gl.getUniformLocation(this.expose, 'share'), 1 / count);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
  }

  async print(seed) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(this.develop);
    gl.bindTexture(gl.TEXTURE_2D, this.light);
    gl.uniform1f(gl.getUniformLocation(this.develop, 'seed'), (seed * 0.6180339) % 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // A busy graphics card may drop the context, and everything after that would be black.
    if (gl.isContextLost()) throw new Error('graphics context lost');
    return this.canvas.convertToBlob({ type: 'image/jpeg', quality: 0.97 });
  }
}

function texture(gl) {
  const made = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, made);
  for (const name of ['MIN_FILTER', 'MAG_FILTER']) {
    gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_${name}`], gl.LINEAR);
  }
  for (const name of ['WRAP_S', 'WRAP_T']) {
    gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_${name}`], gl.CLAMP_TO_EDGE);
  }
  return made;
}

function program(gl, vertex, fragment) {
  const made = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source.trim());
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader));
    }
    gl.attachShader(made, shader);
  }
  gl.linkProgram(made);
  return made;
}

/**
 * What a shot works with. A shot may have
 *   mission, hangar, settings   what is played
 *   models      names of models that the mission itself does not need
 *   skip        seconds, or a condition on the stage: played by the bot before the film starts
 *   pilot       (stage) => command, instead of the bot
 *   set(stage)  puts everything in place
 *   camera(stage, t)  returns { from, to, fov, roll, up }, or nothing for the camera of the game
 *   step(stage, t)    called before each frame, to direct what happens
 *   cues        sounds the game does not report: [second, kind, gain, pan], see events.mjs
 *   sub         pictures per frame of the film, where the motion is fast
 *   exposure    factor on the light, for things that hide in the dark
 *   isDustless  without the dust that rushes past
 *   isClean     without the red warnings
 *   isUnmarked  without the gold on what can be shot: bosses in their own colours
 *   isBeamless  without the rays of large guns, which tint the whole picture when they pass the lens
 *   speed       factor on time, or (t) => factor
 */
export class Stage {
  constructor(dev, shot, plan) {
    this.dev = dev;
    this.shot = shot;
    this.plan = plan;
    this.scene = dev.page.activeMission;
    this.world = this.scene.world;
    this.mission = this.scene.mission;
    this.player = this.scene.player;
    this.rig = this.scene.rig;
    this.lens = this.rig.camera;
    this.time = 0;
    this.events = [];
    this.memory = {};
    this.uploads = [];
    this.dooms = [];
    this.isFilming = false;
  }

  /** Takes the gold off everything there is now, for good, and lets hulls shine that step back for it. */
  unmark() {
    for (const { model } of this.scene.views.views.values()) {
      for (const part of model.parts.values()) {
        part.setLure(0);
        part.setLure = () => {};
        for (const name of ['setStripGlow', 'setEngineGlow']) {
          const set = part[name].bind(part);
          part[name] = (level) => set(Math.max(level, 1));
        }
      }
    }
  }

  get boss() {
    return this.world.entities.find(({ kind }) => kind.startsWith('boss_'));
  }

  /** Middle of a part of a model, wherever it is now. */
  partPlace(entity, name) {
    const node = this.scene.views.views.get(entity.id)?.model.parts.get(name)?.node;
    if (!node) throw new Error(`${entity.kind} has no part ${name}`);
    node.computeWorldMatrix(true);
    const { min, max } = node.getHierarchyBoundingVectors(true);
    return min.add(max).scale(0.5);
  }

  /** Tears a part off a machine right now, however tough it is. */
  wreck(entity, part, way = Vector3.Up()) {
    const { world } = this;
    const at = this.partPlace(entity, part);
    entity.parts.setArmour(part, 0);
    entity.parts.shield = 0;
    for (let i = 0; i < 400 && entity.parts.stateOf(part) < 3; i++) {
      world.damageEntity(entity, part, 150, 'explosive', at, way, way.scale(-1), this.player.id);
    }
  }

  /** An explosion with nothing to blow up, at once and of any size. */
  boom(position, size, velocity = Vector3.Zero(), surface = 'metal') {
    this.scene.vfx.burst(position.clone(), velocity.clone(), size, surface);
    if (!this.isFilming) return;
    this.events.push({
      ...{ t: Number(this.time.toFixed(3)), kind: 'explosion', size, of: 'boom' },
      ...this.seenFrom(position),
    });
  }

  /** Counts down to the moment at which a large hull is torn apart, `at` seconds into the film. */
  doom(entity, at) {
    this.dooms.push({ entity, at: at - chainSeconds(entity.boundingRadius) });
  }

  all(kind) {
    return this.world.entities.filter((entity) => entity.kind === kind && entity.isAlive);
  }

  /** Where an entity is in the present picture, between two steps of the simulation. */
  place(entity) {
    const view = this.scene.views.views.get(entity.id);
    return (view?.model.root.position ?? entity.position).clone();
  }

  turn(entity) {
    const view = this.scene.views.views.get(entity.id);
    return (view?.model.root.rotationQuaternion ?? entity.rotation).clone();
  }

  /** A point given in metres to the right of, above and ahead of an entity. */
  near(entity, right, above, ahead, turn = this.turn(entity)) {
    const out = new Vector3(right, above, ahead);
    out.rotateByQuaternionToRef(turn, out);
    return out.addInPlace(this.place(entity));
  }

  /** A command that asks for nothing but what is given. */
  command(wish = {}) {
    return { ...this.idle, ...wish };
  }

  /** Puts the ship of the player somewhere, flying. */
  launch(from, way, speed, up = Vector3.UpReadOnly) {
    const { player } = this;
    const forward = way.normalizeToNew();
    const rotation = looking(forward, up);
    player.place(from, rotation);
    player.velocity.copyFrom(forward.scale(speed));
    player.flight.velocity.copyFrom(player.velocity);
    player.flight.throttle = 1;
    player.flight.fuel = player.flight.stats.fuelCapacity;
    this.rig.snap(player);
  }

  /** A new enemy that faces a direction. */
  spawn(entity, at, way) {
    const forward = way.normalizeToNew();
    entity.position.copyFrom(at);
    entity.rotation.copyFrom(looking(forward));
    entity.velocity.copyFrom(forward.scale(120));
    return this.world.spawn(entity);
  }

  /**
   * Moves an entity along `path`, which gives its place at a second of the film. It still aims
   * and shoots on its own.
   */
  puppet(entity, path, facing = null) {
    const act = entity.step.bind(entity);
    entity.step = (world, dt) => {
      act(world, dt);
      const next = path(this.time);
      if (dt > 0) entity.velocity.copyFrom(next.subtract(entity.previousPosition).scale(1 / dt));
      entity.position.copyFrom(next);
      entity.rotation.copyFrom(
        looking(facing ? facing(this.time) : entity.velocity.normalizeToNew()),
      );
    };
    entity.teleport(path(this.time));
    entity.velocity.setAll(0);
    return entity;
  }

  /** Moves the ship of the player along a path, nose first. */
  steer(path, facing = null) {
    const { player } = this;
    const act = player.step.bind(player);
    player.step = (world, dt) => {
      act(world, dt);
      const next = path(this.time);
      if (dt > 0) player.velocity.copyFrom(next.subtract(player.previousPosition).scale(1 / dt));
      player.position.copyFrom(next);
      player.holdAttitude(looking(facing ? facing(this.time) : player.velocity.normalizeToNew()));
    };
    player.teleport(path(this.time));
    player.docking = null;
  }

  /** Damages a part of the ship until it is in a state: 1 scratched, 2 critical, 3 broken. */
  breakPart(part, way, state = 3) {
    const { player, world } = this;
    const { damageScale } = player.parts;
    player.parts.damageScale = 1;
    // Bit by bit, for what is left over of a blow goes on into the hull.
    for (let i = 0; i < 100 && player.parts.stateOf(part) < state; i++) {
      player.parts.shield = 0;
      const at = this.place(player);
      world.damageEntity(player, part, 12, 'explosive', at, way.scale(-1), way, 0);
    }
    player.parts.damageScale = damageScale;
  }

  /**
   * Shows the hologram of the HUD in the picture. The rectangle is given in shares of the
   * picture. Where its parts are is written down for the titles, see `callouts.json`.
   */
  showHologram({ x, y, width, height }) {
    const { hologram, hud } = this.scene;
    const page = this.dev.engine.getRenderingCanvas();
    const [w, h] = [page.clientWidth, page.clientHeight];
    hud.onLayout = null;
    hologram.setRect({ x: x * w, y: y * h, width: width * w, height: height * h });
    hologram.isFlickerAllowed = false;
    const update = hologram.update.bind(hologram);
    hologram.update = (state, dt) => {
      hologram.focusLeft = 0;
      const turn = { shipPitch: 0, shipYaw: 0, shipRoll: 0 };
      update({ ...state, shield: 0, ...turn }, dt);
    };
    this.hologram = { x, y, width, height };
    this.callouts = [];
  }

  /** Where the parts are in this frame: in the hologram and on the ship itself. */
  noteCallouts() {
    const { hologram } = this.scene;
    const { x, y, width, height } = this.hologram;
    const frame = {};
    hologram.camera.computeWorldMatrix(true);
    const flat = (place, camera) => {
      const out = Vector3.TransformCoordinates(place, camera.getTransformationMatrix());
      return [(out.x + 1) / 2, (1 - out.y) / 2];
    };
    for (const [part, { center }] of hologram.parts) {
      const place = new Vector3();
      center.rotateByQuaternionToRef(hologram.attitude, place);
      const [u, w] = flat(place, hologram.camera);
      const onShip = flat(this.near(this.player, center.x, center.y, center.z), this.lens);
      frame[part] = {
        holo: [x + u * width, y + w * height],
        ship: onShip.every((share) => share > 0 && share < 1) ? onShip : null,
        state: this.player.parts.stateOf(part),
      };
    }
    this.callouts.push(frame);
  }

  drones(count, at) {
    return spawnDrones(this.world, count, at);
  }

  /** Lets the simulation and all effects run on without drawing anything. */
  run(seconds, step = FRAME) {
    for (let left = seconds; left > 1e-6; left -= step) {
      this.scene.isPaused = false;
      // The game slows down for the end of a boss by itself. Here the shot decides.
      this.scene.slowMotion = 0;
      if (this.isSettling) this.time = -left;
      this.execute();
      this.dev.page.update(Math.min(step, left));
    }
  }

  execute() {
    for (const doom of this.dooms) {
      if (doom.isDone || this.time < doom.at) continue;
      doom.isDone = true;
      this.world.destroy(doom.entity);
    }
  }

  async prepare() {
    const { dev, shot, scene, rig, world, plan } = this;
    dev.engine.stopRenderLoop();
    const { Autopilot } = await import('/src/gameplay/bot/Autopilot.ts');
    const { createPilotCommand } = await import('/src/contracts/command.ts');
    this.idle = createPilotCommand();
    this.bot = new Autopilot(this.mission);
    const enemies = '/src/gameplay/enemies';
    [this.kinds] = await Promise.all([
      Promise.all(
        ['Interceptor', 'Frigate', 'Bomber', 'Ace'].map(async (name) => [
          name,
          (await import(`${enemies}/${name}.ts`))[name],
        ]),
      ).then(Object.fromEntries),
    ]);
    this.fly = null;
    scene.pilot = (dt) => {
      this.player.flight.fuel = this.player.flight.stats.fuelCapacity;
      if (this.mission.choice) this.mission.choose(this.mission.choice.options[0].id);
      return this.fly ? this.fly(this, dt) : this.bot.read(dt);
    };
    // Marks that help a player have no place in a film.
    const { spots } = scene.hazards;
    scene.hazards.views?.forEach((view) => {
      if (view.constructor.name.includes('WeakSpotMarks')) view.update = () => {};
    });
    this.spots = spots;
    if (shot.exposure) scene.pipeline.exposure *= shot.exposure;
    if (shot.isDustless) scene.dust.quads.mesh.setEnabled(false);
    if (shot.isClean) scene.vfx.telegraphs.start = () => {};
    if (shot.isBeamless) scene.vfx.fireBeam = () => {};
    if (shot.sturdy !== undefined) this.player.parts.damageScale = shot.sturdy;

    const followGame = rig.update.bind(rig);
    rig.update = (w, player, blend, dt) => {
      followGame(w, player, blend, dt);
      this.aim(dt);
    };

    if (typeof shot.skip === 'function') {
      for (let i = 0; i < 60 * 600 && !shot.skip(this); i++) this.run(FRAME);
    } else this.run(shot.skip ?? 0.5);
    console.log(`stage: starts at ${world.time.toFixed(2)} s, ${this.mission.status}`);
    this.listen();
    await Promise.all((shot.models ?? []).map((name) => scene.library.load(name)));
    await shot.set?.(this);
    if (shot.pilot) this.fly = shot.pilot;
    this.film3 = new Film(dev.engine.getRenderingCanvas(), plan.width, plan.height);
    if (shot.settle) {
      this.isSettling = true;
      this.run(shot.settle);
      this.isSettling = false;
    }
    if (shot.isUnmarked) this.unmark();
    this.time = 0;
    this.isFilming = true;
    for (let i = 0; i < 60; i++) {
      dev.page.update(0);
      dev.page.scene.render();
      if (i > 6 && dev.page.scene.isReady()) break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }

  /** Puts the camera where the shot wants it. */
  aim(dt) {
    const { shot, lens, rig } = this;
    if (!shot.camera || (!this.isFilming && !this.isSettling)) return;
    const view = shot.camera(this, this.isFilming ? this.time : 0);
    if (!view) return;
    lens.position.copyFrom(view.from);
    const forward = view.to.subtract(view.from).normalize();
    const up = view.up ?? Vector3.UpReadOnly;
    const rotation = looking(forward, up);
    if (view.roll) {
      rotation.multiplyInPlace(Quaternion.RotationAxis(Vector3.Forward(), view.roll));
    }
    lens.rotationQuaternion.copyFrom(rotation);
    lens.fov = view.fov ?? 0.8;
    if (view.shake !== 0) rig.applyShake(lens.rotationQuaternion, dt, view.shake ?? 0);
  }

  async film(from, to, every) {
    const { dev, shot, plan } = this;
    for (let frame = from; frame < to; frame++) {
      const t = frame * FRAME;
      const speed = typeof shot.speed === 'function' ? shot.speed(t) : (shot.speed ?? 1);
      this.time = t;
      this.execute();
      shot.step?.(this, t);
      const isSeen = frame % every === 0;
      const count = isSeen ? plan.sub : 1;
      const open = isSeen ? SHUTTER : 1;
      for (let i = 0; i < count; i++) {
        const share = open / count;
        this.time = t + (i + 1) * share * FRAME;
        this.scene.isPaused = false;
        this.scene.slowMotion = 0;
        dev.page.update(FRAME * speed * share);
        dev.page.scene.render();
        if (this.hologram) this.scene.renderOverlay();
        if (!isSeen) break;
        this.film3.add(i, count);
      }
      if (!isSeen) continue;
      if (open < 1) dev.page.update(FRAME * speed * (1 - open));
      if (this.hologram) this.noteCallouts();
      const name = String(frame).padStart(5, '0');
      if (dev.engine._gl.isContextLost()) throw new Error('graphics context lost');
      const picture = await this.film3.print(frame);
      const upload = fetch(`${plan.storeUrl}/${shot.name}/${name}.jpg`, {
        method: 'POST',
        body: picture,
      });
      this.uploads.push(upload);
      if (this.uploads.length > 6) await this.uploads.shift();
    }
  }

  async finish() {
    await Promise.all(this.uploads);
    return { events: this.events, callouts: this.callouts ?? null };
  }

  /** Notes what happens, for the sound. */
  listen() {
    const { world, player, events } = this;
    const note = (kind, position, more = {}) => {
      if (!this.isFilming) return;
      const view = position ? this.seenFrom(position) : {};
      events.push({ t: Number(this.time.toFixed(3)), kind, ...view, ...more });
    };
    const kindOf = (id) => world.entity(id)?.kind ?? (id === player.id ? 'player' : '');
    const on = (name, handle) => world.events.on(name, handle);
    on('explosion', ({ entityId, position, size }) =>
      note('explosion', position, { size, of: kindOf(entityId) }),
    );
    on('blast', ({ position, radius }) => note('blast', position, { size: radius }));
    on('shotFired', ({ shooterId, weapon, position }) =>
      note('shot', position, { weapon, of: kindOf(shooterId) }),
    );
    on('beamFired', ({ ownerId, origin, seconds, damage }) =>
      note('beam', origin, { of: kindOf(ownerId), seconds, damage }),
    );
    on('hit', ({ targetId, position, severity }) => {
      if (severity > 0.3) note('hit', position, { of: kindOf(targetId), severity });
    });
    on('partChanged', ({ entityId, part, state, position }) =>
      note('part', position, { of: kindOf(entityId), part, state }),
    );
    on('obstacleDestroyed', ({ position, radius }) => note('rock', position, { size: radius }));
    on('portalPassed', ({ entityId, to }) => note('portal', to, { of: kindOf(entityId) }));
    on('boostChanged', ({ isOn }) => note('boost', null, { isOn }));
    on('abilityUsed', ({ ability, position }) => note('ability', position, { ability }));
    on('dodged', () => note('dodge', null));
  }

  seenFrom(position) {
    const { lens } = this;
    const away = position.subtract(lens.position);
    const right = lens.getDirection(Vector3.Right());
    const metres = away.length();
    return {
      metres: Math.round(metres),
      pan: Number((Vector3.Dot(away, right) / Math.max(metres, 1)).toFixed(2)),
    };
  }
}

/** The attitude of something that looks along a direction. */
function looking(forward, up = Vector3.UpReadOnly) {
  return lookRotationToRef(forward, up, new Quaternion());
}
