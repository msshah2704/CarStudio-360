// Data-only messages. No cached pages, client data, or provider-supplied URLs.
self.addEventListener("push", (event) => {
	if (event.data?.json()?.data?.kind !== "assignment") return;
	event.waitUntil(
		self.registration.showNotification("MonsterTheCarWorld", {
			body: "New work assigned to you. Open your inbox for details.",
		}),
	);
});
self.addEventListener("notificationclick", (event) => {
	event.notification.close();
	event.waitUntil(
		(async () => {
			let path = "/staff?section=inbox";
			try {
				const res = await fetch("/api/v1/me", {
					credentials: "same-origin",
					cache: "no-store",
				});
				if (res.ok) {
					const user = await res.json();
					path =
						(user.role === "Customer"
							? "/customer"
							: user.permissions?.includes("accounts.manage")
								? "/admin"
								: "/staff") + "?section=inbox";
				}
			} catch {}
			await self.clients.openWindow(new URL(path, self.location.origin).href);
		})(),
	);
});
