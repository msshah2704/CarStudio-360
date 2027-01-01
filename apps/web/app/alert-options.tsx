"use client";
import { useEffect, useState } from "react";
import { api } from "./studio-api";

const config = {
	apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
	appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
	projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
	messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_SENDER_ID,
};
const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;
async function register(publicKey?: string) {
	if ((await Notification.requestPermission()) !== "granted") throw Error();

	const serviceWorkerRegistration = await navigator.serviceWorker.register(
		"/alerts-sw.js",
		{ scope: "/alerts/" },
	);
	if (!serviceWorkerRegistration.active) {
		const worker =
			serviceWorkerRegistration.installing ?? serviceWorkerRegistration.waiting;
		if (!worker) throw Error();
		await new Promise<void>((resolve, reject) => {
			const timeout = setTimeout(() => reject(Error()), 8000);
			function ready() {
				if (worker?.state === "activated") {
					clearTimeout(timeout);
					resolve();
				}
			}
			worker.addEventListener("statechange", ready);
			ready();
		});
	}
	if (publicKey) {
		const sub = await serviceWorkerRegistration.pushManager.subscribe({
			userVisibleOnly: true,
			applicationServerKey: publicKey,
		});
		const { endpoint, keys } = sub.toJSON();
		return { endpoint, keys };
	}
	const [{ initializeApp }, { getToken, getMessaging, isSupported }] =
		await Promise.all([import("@firebase/app"), import("@firebase/messaging")]);
	if (!(await isSupported())) throw Error();
	const token = await getToken(getMessaging(initializeApp(config)), {
		vapidKey,
		serviceWorkerRegistration,
	});
	if (!token) throw Error();
	return token;
}
type Options = { publicKey?: string; registered: boolean; push: boolean };
export function AlertOptions() {
	const [options, set] = useState<Options>(),
		[message, report] = useState(""),
		[busy, wait] = useState(false);
	useEffect(() => {
		api("showroom/destinations")
			.then(set)
			.catch(() =>
				report("Could not load alert preferences. Reload to retry."),
			);
	}, []);
	const push = options?.registered;
	const apple =
		typeof navigator !== "undefined" &&
		(/iPhone|iPad|iPod/.test(navigator.userAgent) ||
			(navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
	const install =
		apple &&
		!window.matchMedia("(display-mode: standalone)").matches &&
		!(navigator as Navigator & { standalone?: boolean }).standalone;
	const blocked =
		typeof Notification !== "undefined" && Notification.permission === "denied";
	const supported =
		(options?.publicKey
			? location.hostname === "monsterthecarworld.pages.dev" ||
				location.hostname === "127.0.0.1"
			: !!vapidKey && Object.values(config).every(Boolean)) &&
		typeof window !== "undefined" &&
		"Notification" in window &&
		"serviceWorker" in navigator &&
		"PushManager" in window;
	async function change() {
		wait(true);
		report("");
		try {
			await api("showroom", {
				action: "notifyPush",
				token: push ? null : await register(options?.publicKey),
			});
			const updated = await api("showroom/destinations");
			set(updated);
			if (updated.registered === push) throw Error();
			report(
				push
					? "Alerts stopped on this device."
					: "This device can now receive new assignments.",
			);
		} catch {
			report(
				"Could not update this device. Check notification permissions, then try again.",
			);
		} finally {
			wait(false);
		}
	}
	async function preview() {
		wait(true);
		try {
			const reg = await navigator.serviceWorker.getRegistration("/alerts/");
			if (!reg || !(await reg.pushManager.getSubscription())) {
				report(
					"This browser has no active subscription. Turn alerts off, then enable them again.",
				);
				return;
			}
			await reg.showNotification("MonsterTheCarWorld", {
				body: "Device notification test. No new work was assigned.",
			});
			report(
				"Test requested on this device. If no banner appears, check notification settings and Focus.",
			);
		} catch {
			report(
				"Could not show a test. Check notification permissions on this device.",
			);
		} finally {
			wait(false);
		}
	}
	if (!options) return message ? <p role="alert">{message}</p> : null;
	return (
		<section className="opsCard" aria-label="Device alerts">
			<strong>Work assignments</strong>
			<p>
				{!options?.push
					? "New work appears in this inbox. Device alerts are currently off."
					: install
						? "On iPhone or iPad, open this page in Safari. Tap Share → Add to Home Screen, then open the new icon. Sign in with the same staff account and enable alerts under Notifications."
						: blocked
							? "Notifications are blocked. Allow notifications for this site in browser and phone settings, then reload."
							: !supported
								? "Device alerts are unavailable here. On Android, open MonsterTheCarWorld in a regular Chrome tab."
								: push
									? "Alerts are on for this device, even when this tab is closed. Signing out stops them here."
									: "Enable alerts on this device before a new assignment. Stay signed in when you close the site. Earlier assignments remain in your inbox."}
			</p>
			{(push || (options?.push && supported && !install && !blocked)) && (
				<button
					type="button"
					disabled={busy}
					aria-pressed={push}
					onClick={change}
				>
					{push ? "Turn off on this device" : "Enable on this device"}
				</button>
			)}
			{push && options.push && supported && !install && !blocked && (
				<button type="button" onClick={preview} disabled={busy}>
					Test this device
				</button>
			)}
			<p role="status">{message}</p>
		</section>
	);
}
