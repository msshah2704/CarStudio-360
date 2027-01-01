import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createAuthQueue } from "./auth-queue.mjs";

const admit = createAuthQueue(100);
const [a, b, c, d] = Array.from({ length: 4 }, () => new EventEmitter());
const post = (url, res) => admit({ method: "POST", url }, res);
assert.equal(await post("/api/v1/auth/login", a), true);
const order = [];
const second = post("/api/auth/customer", b).then((ok) => {
	assert.ok(ok);
	order.push(2);
});
const third = post("/api/v1/auth/login?x=1", c).then((ok) => {
	assert.ok(ok);
	order.push(3);
});
assert.equal(await post("/api/auth/login", d), false);
assert.equal(await post("/api/v1/auth/logout", d), true);
assert.equal(await post("/api/v1/auth/register", d), false);
assert.equal(
	await admit({ method: "GET", url: "/api/v1/auth/owner" }, d),
	true,
);
assert.equal(await post("/api/v1/showroom", d), true);
assert.deepEqual(order, []);
a.emit("close");
await second;
assert.deepEqual(order, [2]);
b.emit("close");
await third;
assert.deepEqual(order, [2, 3]);
const cancelled = post("/api/v1/auth/customer", d);
d.emit("close");
assert.equal(await cancelled, false);
assert.equal(await post("/api/v1/auth/login", d), false);
c.emit("close");
assert.equal(await post("/api/auth/login", a), true);
a.emit("close");
console.log(
	"Passed mixed API versions, ordering, overflow, timeout, disconnect, recovery and unrelated routes",
);
