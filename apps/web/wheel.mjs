import * as T from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
// Bundle with esbuild wheel.mjs --bundle --minify --format=esm --outfile=public/generated/wheel.js (three 0.180.0)
export function mount(stage, failed) {
	const reduce = matchMedia("(prefers-reduced-motion:reduce)").matches;
	let spin = 0,
		lx = 0,
		ready = true;
	const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
	renderer.setPixelRatio(
		Math.min(devicePixelRatio, innerWidth < 768 ? 1 : 1.5),
	);
	renderer.toneMapping = T.ACESFilmicToneMapping;
	renderer.toneMappingExposure = 1.27;
	const scene = new T.Scene(),
		cam = new T.PerspectiveCamera(36, 1, 0.1, 30);
	cam.position.z = 5.36;
	const pm = new T.PMREMGenerator(renderer),
		room = new RoomEnvironment();
	const env = pm.fromScene(room, 0.035);
	scene.environment = env.texture;
	room.dispose();
	pm.dispose();
	const wheel = new T.Group(),
		face = new T.Group();
	scene.add(wheel);
	wheel.add(face);
	function mat(color, r = 0.2, m = 1) {
		return new T.MeshStandardMaterial({ color, roughness: r, metalness: m });
	}
	const metal = mat(0x908f8b, 0.23),
		edge = mat(0xd4d1c8, 0.15),
		dark = mat(0x262628, 0.35),
		disc = mat(0x444446, 0.48),
		rubber = mat(0x080809, 0.86, 0.04),
		black = mat(0x08080a, 0.5, 0.4),
		copper = mat(0x9c310e, 0.28, 0.76);
	function mesh(g, m, z = 0, parent = face) {
		const a = new T.Mesh(g, m);
		parent.add(a);
		a.position.z = z;
		return a;
	}
	function ring(r, t, m, z) {
		return mesh(new T.TorusGeometry(r, t, 10, 128), m, z);
	}
	function cylinder(r, d, m, z, seg = 100) {
		const a = mesh(new T.CylinderGeometry(r, r, d, seg), m, z);
		a.rotation.x = Math.PI / 2;
		return a;
	}
	function lathe(coords, m) {
		const g = new T.LatheGeometry(
			coords.map((a) => new T.Vector2(...a)),
			144,
		);
		const a = mesh(g, m);
		a.rotation.x = Math.PI / 2;
		m.side = T.DoubleSide;
	}
	lathe(
		[
			[0.99, -0.34],
			[1.16, -0.37],
			[1.28, -0.35],
			[1.34, -0.27],
			[1.35, -0.19],
			[1.35, 0.22],
			[1.32, 0.31],
			[1.25, 0.37],
			[1.12, 0.38],
			[1.02, 0.33],
		],
		rubber,
	);
	lathe(
		[
			[1.04, -0.36],
			[1.04, 0.33],
			[0.986, 0.35],
			[0.96, 0.28],
			[0.96, -0.36],
		],
		dark,
	);
	ring(1.028, 0.022, edge, 0.335);
	ring(0.982, 0.017, metal, 0.334);
	ring(1.09, 0.006, black, 0.36);
	ring(1.24, 0.006, black, 0.37);
	for (const z of [-0.18, -0.06, 0.06, 0.18]) ring(1.342, 0.013, black, z);
	function repeats(g, m, count, r, z, slant = 0) {
		const a = new T.InstancedMesh(g, m, count),
			o = new T.Object3D();
		for (let j = 0; j < count; j++) {
			const t = (j * 2 * Math.PI) / count;
			o.position.set(Math.cos(t) * r, Math.sin(t) * r, z);
			o.rotation.set(0, 0, t);
			o.rotateX(slant);
			o.updateMatrix();
			a.setMatrixAt(j, o.matrix);
		}
		face.add(a);
		return a;
	}
	repeats(new T.BoxGeometry(0.018, 0.013, 0.53), black, 108, 1.345, 0, 0.095);
	repeats(new T.BoxGeometry(0.052, 0.007, 0.006), black, 180, 1.192, 0.377);
	cylinder(0.838, 0.076, disc, -0.085);
	for (const r of [0.48, 0.53, 0.76, 0.82]) ring(r, 0.002, dark, -0.046);
	for (let i = 0; i < 3; i++)
		repeats(
			new T.CircleGeometry(0.016, 10),
			black,
			36,
			0.6 + 0.078 * i,
			-0.045,
		).rotation.z = 0.05 * i;
	const brake = mesh(
		new RoundedBoxGeometry(0.245, 0.63, 0.18, 4, 0.052),
		copper,
		0.035,
		wheel,
	);
	brake.position.x = 0.712;
	brake.rotation.z = -0.12;
	for (const y of [-0.22, 0.22]) {
		const mount = mesh(
			new RoundedBoxGeometry(0.18, 0.132, 0.13, 3, 0.03),
			copper,
			0.04,
			brake,
		);
		mount.position.y = y;
		mount.position.x = -0.063;
		const bolt = mesh(new T.CircleGeometry(0.019, 12), dark, 0.108, brake);
		bolt.position.set(-0.091, y, 0.108);
	}
	for (const y of [-0.09, -0.045, 0, 0.045, 0.09]) {
		const slot = mesh(
			new RoundedBoxGeometry(0.134, 0.014, 0.022, 2, 0.004),
			dark,
			0.089,
			brake,
		);
		slot.position.y = y;
	}

	for (const s of [-1, 1]) {
		const shape = new T.Shape();
		const pts = [
			[0.177, 0.015],
			[0.31, 0.017],
			[0.88, 0.15],
			[1.005, 0.148],
			[1.005, 0.258],
			[0.89, 0.239],
			[0.37, 0.137],
			[0.18, 0.097],
		];
		pts.forEach(([x, y], i) => {
			shape[i ? "lineTo" : "moveTo"](x, s * y);
		});
		shape.closePath();
		const geo = new T.ExtrudeGeometry(shape, {
			depth: 0.084,
			bevelThickness: 0.012,
			bevelSize: 0.012,
			bevelSegments: 3,
		});
		const p = geo.attributes.position;
		for (let j = 0; j < p.count; j++) {
			const x = p.getX(j);
			p.setZ(j, p.getZ(j) + 0.17 * Math.sin((x - 0.2) * 2.43));
		}
		geo.computeVertexNormals();
		for (let j = 0; j < 5; j++)
			mesh(geo, [metal, dark], 0.08).rotation.z = (j * 2 * Math.PI) / 5 + 0.31;
	}
	cylinder(0.28, 0.145, metal, 0.126);
	ring(0.268, 0.009, edge, 0.2);
	cylinder(0.142, 0.05, dark, 0.205);
	ring(0.135, 0.006, edge, 0.231);
	repeats(new T.CircleGeometry(0.044, 30), black, 5, 0.201, 0.2);
	repeats(new T.CircleGeometry(0.028, 6), edge, 5, 0.201, 0.202);
	for (const x of [-0.034, 0.025]) {
		const bar = mesh(new T.BoxGeometry(0.027, 0.123, 0.012), edge, 0.235);
		bar.rotation.z = -0.37;
		bar.position.x = x;
	}
	const key = new T.DirectionalLight(0xffe4cc, 3),
		rim = new T.DirectionalLight(0xaacfff, 2);
	scene.add(key, rim);
	rim.position.set(-4, 2, -1);
	key.position.set(3, 4, 3);
	stage.append(renderer.domElement);
	renderer.domElement.addEventListener("webglcontextlost", failed);
	const yaw = -0.56,
		zoom = 1;
	let frame = 0,
		on = true,
		target = metal.color.clone(),
		scroll = 0;
	wheel.rotation.set(0.14, reduce ? yaw : -1, 0);
	face.rotation.z = reduce ? 0 : -1.1;
	function tick() {
		frame = 0;
		if (!ready || !on || document.hidden) return;
		let delta = 0;
		function move(obj, k, val) {
			const d = val - obj[k];
			delta += Math.abs(d);
			obj[k] += d * (reduce ? 1 : 0.104);
		}
		move(face.rotation, "z", spin + scroll * 0.9);
		move(wheel.rotation, "y", yaw + 0.12 * lx + scroll * 0.32);
		move(key.position, "x", 2 + lx * 4);
		move(wheel.scale, "x", zoom + scroll * 0.12);
		wheel.scale.setScalar(wheel.scale.x);
		metal.color.lerp(target, reduce ? 1 : 0.12);
		delta += Math.abs(target.r - metal.color.r);
		renderer.render(scene, cam);
		if (!reduce && delta > 0.001) render();
	}
	function render() {
		if (!frame && ready) frame = requestAnimationFrame(tick);
	}
	const size = new ResizeObserver(() => {
		const w = stage.clientWidth,
			h = stage.clientHeight;
		renderer.setSize(w, h, false);
		cam.aspect = w / h;
		cam.position.z = 5.36 / Math.min(1, w / h);
		cam.updateProjectionMatrix();
		render();
	});
	size.observe(stage);
	const observer = new IntersectionObserver(([e]) => {
		on = e.isIntersecting;
		render();
	});
	observer.observe(stage);
	document.addEventListener("visibilitychange", render);
	let last = null;
	stage.onpointerdown = (e) => {
		last = e.clientX;
		stage.setPointerCapture(e.pointerId);
	};
	stage.onlostpointercapture = () => (last = null);
	stage.onpointermove = (e) => {
		if (last !== null) {
			spin += (e.clientX - last) * 0.012;
			last = e.clientX;
		} else if (!reduce && e.pointerType === "mouse") {
			lx = (e.offsetX / stage.clientWidth) * 2 - 1;
		}
		render();
	};
	stage.onkeydown = (e) => {
		if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
			e.preventDefault();
			spin += e.key === "ArrowLeft" ? -0.36 : 0.36;
			render();
		}
	};

	function track() {
		if (!reduce) {
			scroll = Math.max(
				-1,
				Math.min(1, 1 - (2 * stage.getBoundingClientRect().top) / innerHeight),
			);
			render();
		}
	}
	window.addEventListener("scroll", track, { passive: true });
	track();
	return {
		finish(i) {
			target.set([0x908f8b, 0xb37642, 0x39393d][i]);
			render();
		},
		dispose() {
			ready = false;
			cancelAnimationFrame(frame);
			observer.disconnect();
			size.disconnect();
			window.removeEventListener("scroll", track);
			document.removeEventListener("visibilitychange", render);
			stage.onpointerdown =
				stage.onpointermove =
				stage.onlostpointercapture =
				stage.onkeydown =
					null;
			renderer.domElement.removeEventListener("webglcontextlost", failed);
			renderer.domElement.remove();
			scene.traverse((o) => {
				o.geometry?.dispose();
				if (Array.isArray(o.material)) {
					for (const material of o.material) material.dispose();
				} else o.material?.dispose();
				if (o.isInstancedMesh) o.dispose();
			});
			env.dispose();
			renderer.dispose();
		},
	};
}
