import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
export async function checkPortals(call, admin, create) {
	const password = randomUUID();
	const details = {
		name: "Test",
		email: `${randomUUID()}@example.org`,
		password,
	};
	for (const kind of ["admin", "staff"]) {
		assert.equal(
			(
				await call("auth/register", "", {
					...details,
					kind,
					code: randomUUID(),
				})
			).status,
			400,
		);
		assert.equal(
			(await call("accounts/invite", admin, { kind, email: details.email }))
				.status,
			400,
		);
	}
	assert.equal((await call("accounts/staff", "", details)).status, 401);
	assert.equal(
		(await call("accounts/staff", admin, { ...details, role: "Owner" })).status,
		400,
	);
	assert.equal((await call("accounts/staff", admin, details)).status, 201);
	assert.equal((await call("accounts/staff", admin, details)).status, 409);
	async function signin(password) {
		const r = await call("auth/login", "", { email: details.email, password });
		assert.equal(r.status, 201);
		const cookie = r.headers.get("set-cookie").split(";")[0];
		assert.deepEqual(
			(await r.json()).user,
			await (await call("me", cookie)).json(),
		);
		return cookie;
	}
	const staff = { email: details.email, cookie: await signin(password) };
	const other = await signin(password);
	assert.equal(
		(await call("accounts/staff", staff.cookie, details)).status,
		403,
	);
	const changed = randomUUID();
	assert.equal(
		(
			await call("accounts/password", staff.cookie, {
				current: password,
				password: changed,
			})
		).status,
		201,
	);
	assert.equal((await call("me", other)).status, 401);
	staff.cookie = await signin(changed);
	const email = `${randomUUID()}@example.org`;
	const invitation = await call("accounts/invite", staff.cookie, {
		email,
		kind: "customer",
	});
	assert.equal(invitation.status, 201);
	const { code } = await invitation.json();
	const body = { email, code, name: "Customer", kind: "customer", password };
	assert.equal(
		(
			await call("auth/register", "", {
				...body,
				email: "different@example.org",
			})
		).status,
		403,
	);
	assert.equal((await call("auth/register", "", body)).status, 201);
	assert.equal((await call("auth/register", "", body)).status, 403);
	const response = await call("auth/customer", "", { email, password });
	assert.equal(response.status, 201);
	const customer = {
		email,
		cookie: response.headers.get("set-cookie").split(";")[0],
	};
	assert.equal(
		(await call("accounts/staff", customer.cookie, details)).status,
		403,
	);
	assert.deepEqual(
		(await response.json()).user,
		await (await call("me", customer.cookie)).json(),
	);
	const parent = await create("category", { code: randomUUID(), name: "Test" });
	const id = await create("sku", {
		code: randomUUID(),
		name: "Lens",
		parent,
		product: "Lens",
		brand: "Example",
		variant: "S",
		minimum: "1",
		installation: "0",
		unit: "piece",
		price: "15",
		description: "Sample",
		image: "camera",
	});
	const price = { id, version: 1, price: "125.25" };
	assert.equal(
		(await call("products", admin, { ...price, name: "Other" })).status,
		400,
	);
	assert.equal((await call("products", staff.cookie, price)).status, 403);
	assert.equal((await call("items", staff.cookie, {})).status, 403);
	assert.equal(
		(
			await call("catalogue", staff.cookie, {
				action: "save",
				kind: "sku",
				id,
				version: 1,
				data: { price: "1" },
			})
		).status,
		403,
	);
	assert.equal((await call("products", admin, price)).status, 201);
	assert.equal((await call("products", admin, price)).status, 409);
	assert.equal((await call("products", customer.cookie, price)).status, 403);
	for (const route of ["accounts", "inventory", "catalogue", "audit", "team"])
		assert.equal((await call(route, customer.cookie)).status, 403);
	const products = await (await call("products", customer.cookie)).json();
	assert.deepEqual(
		products.find((p) => p.id === id),
		{
			id,
			name: "Lens",
			price: "125.25",
			description: "Sample",
			image: "camera",
		},
	);
	const vehicle = await create("vehicle", {
		code: randomUUID(),
		name: "Example",
		make: "Test",
		model: "SUV",
		generation: "I",
		year: "2025",
		variant: "EX",
		colour: "Red",
	});
	const data = {
		name: "New item",
		code: randomUUID(),
		parent,
		unit: "piece",
		product: "Example",
		price: "100",
		installation: "15",
		minimum: "1",
		brand: "Test",
		variant: "Standard",
	};
	const save = (body) => call("items", admin, body);
	const added = await save({
		data,
		compatible: [vehicle],
		stock: { previous: null, quantity: "5" },
	});
	assert.equal(added.status, 201);
	const item = (await added.json()).id;
	const update = { id: item, version: 1, data: { ...data, price: "175" } };
	assert.equal(
		(await save({ ...update, stock: { previous: "7", quantity: "2" } })).status,
		409,
	);
	assert.equal(
		(await save({ ...update, stock: { previous: "5", quantity: "2" } })).status,
		201,
	);
	assert.equal(
		(await (await call("inventory", staff.cookie)).json())[item].quantity,
		"2.000",
	);
	const extras = await (
		await call(`studio?vehicle=${vehicle}`, customer.cookie)
	).json();
	assert.equal(extras.find((x) => x.id === item)?.price, "175");
	assert.equal(extras.find((x) => x.id === item)?.available, true);
	assert.equal(
		extras.some((x) => x.id === id),
		false,
	);
	assert.equal(
		(
			await call("catalogue", admin, {
				action: "archive",
				id: item,
				version: 2,
			})
		).status,
		409,
	);
	console.log(
		"PASS stock adjustment, stale rollback, compatibility and price filtering",
	);
	const accounts = await (await call("accounts", admin)).json();
	for (const member of [customer, staff]) {
		for (const path of ["cms", "operations"]) {
			assert.equal((await call(path, member.cookie)).status, 403);
			assert.equal((await call(path, member.cookie, {})).status, 403);
		}
		assert.equal(
			(await call("operations/document", member.cookie, { id: randomUUID() }))
				.status,
			403,
		);
	}
	const client = accounts.find((a) => a.email === customer.email);
	const invoice = {
		kind: "invoice",
		number: randomUUID(),
		day: "2026-12-20",
		person: client.id,
		vehicle: "Demo",
		reference: "",
		taxType: "Non-GST",
		lines: [{ quantity: 1, name: "Demo", price: "100.01" }],
	};
	const original = await call("operations", admin, invoice);
	assert.equal(original.status, 201);
	const { id: billId } = await original.json();
	assert.equal((await call("operations", admin, invoice)).status, 409);
	const payment = {
		kind: "payment",
		reference: billId,
		amount: "60",
		method: "Cash",
		day: invoice.day,
	};
	const results = await Promise.all(
		[1, 2].map(() => call("operations", admin, payment)),
	);
	assert.deepEqual(results.map((r) => r.status).sort(), [201, 400]);
	const download = await (
		await call("operations/document", admin, { id: billId })
	).json();
	assert.equal(download.document.total, "100.01");
	assert.equal(download.entries.length, 1);
	console.log(
		"PASS CMS and payroll restrictions, invoice snapshot and concurrent overpayment guard",
	);
	for (const member of [customer, staff]) {
		const { id, kind } = accounts.find((a) => a.email === member.email);
		assert.equal(
			(await call("accounts/toggle", admin, { id, kind, active: false }))
				.status,
			201,
		);
		assert.equal((await call("me", member.cookie)).status, 401);
	}
	console.log(
		"PASS portal registration, single use, invitation scope, staff price edit denial, customer restrictions and revocation",
	);
}
