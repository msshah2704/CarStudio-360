"use client";
import { Wordmark } from "./branding";
import { studioName, useBrand, refreshBrand } from "./studio-name";
import { FeatureBoundary } from "./boundary";
import Link from "next/link";
import Catalogue from "./catalogue";
import { useState, useEffect, type FormEvent } from "react";
import { ArrowRight, LockKeyhole, LogOut, UsersRound } from "lucide-react";
import { Button, Field } from "../../../packages/ui";
type Staff = {
	name: string;
	role: string;
	showroom: string;
	permissions: string[];
};
async function request(path: string, data?: object) {
	const res = await fetch(`/api/${path}`, {
		cache: "no-store",
		signal: AbortSignal.timeout(path === "auth/login" ? 18000 : 6000),
		...(data
			? {
					method: "POST",
					headers: { "Content-Type": "application/json", "X-Studio": "1" },
					body: JSON.stringify(data),
				}
			: {}),
	});
	if (!res.ok) throw Error(String(res.status));
	return res.json();
}
export default function Page() {
	useBrand();
	const [user, setUser] = useState<Staff>(),
		[error, setError] = useState(""),
		[busy, setBusy] = useState(true);

	const [show, setShow] = useState(false);
	const [team, setTeam] = useState<Staff[]>([]);
	useEffect(() => {
		request("me")
			.then(setUser)
			.catch((e) => {
				if (String(e) !== "Error: 401")
					setError(
						"Staff access is temporarily unavailable. Try again shortly.",
					);
			})
			.finally(() => setBusy(false));
	}, []);
	async function act(work: () => Promise<void>) {
		setBusy(true);
		setError("");
		try {
			await work();
		} catch (e) {
			setError(
				String(e) === "Error: 429"
					? "Too many attempts. Try again in a minute."
					: String(e) === "Error: 401"
						? "Check your credentials and authentication code."
						: "Unable to complete the request. Please try again.",
			);
		} finally {
			setBusy(false);
		}
	}
	function submit(e: FormEvent<HTMLFormElement>) {
		e.preventDefault();
		const data = Object.fromEntries(new FormData(e.currentTarget));
		if (!data.otp) delete data.otp;
		act(async () => {
			await request("auth/login", data);
			setUser(await request("me"));
			refreshBrand().catch(() => {});
		});
	}
	if (show && user)
		return (
			<FeatureBoundary back={() => setShow(false)}>
				<Catalogue
					permissions={user.permissions}
					showroom={studioName(user.showroom)}
					back={() => setShow(false)}
				/>
			</FeatureBoundary>
		);
	return (
		<main className="staffAccess">
			<section>
				<Wordmark />
				<div className="drawing" aria-hidden="true">
					<svg
						viewBox="0 0 640 240"
						fill="none"
						stroke="currentColor"
						strokeWidth="2"
					>
						<title>Studio coupe</title>
						<path d="M33 169L40 125 62 116 98 85 74 79 131 79Q296 -10 431 98L555 122Q612 133 613 171L624 190H551M443 190H196M88 190L26 181Z" />
						<path d="M112 90Q274 9 411 102L331 98 300 84 303 100 138 98Z M244 56L226 101M391 104L374 169 205 181M46 128L105 141 74 118M523 125L569 148 602 150M337 179L444 139M221 123H248" />
						{[142, 497].map((x) => (
							<g key={x} transform={`translate(${x} 171)`}>
								{[55, 43, 32, 8].map((r) => (
									<circle key={r} r={r} />
								))}
								{Array.from({ length: 10 }, (_, k) => (
									<path
										key={String(k * 36)}
										transform={`rotate(${k * 36})`}
										d="M0 8L8 31"
									/>
								))}
							</g>
						))}
					</svg>
				</div>
				<small>01 / 01　 •　 STUDIO OPERATIONS</small>
			</section>
			<article>
				<Link href="/showroom" style={{ color: "var(--accent)" }}>
					Showroom &amp; account portals ↗
				</Link>
				{user ? (
					<div>
						<small>
							{studioName(user.showroom)} / {user.role}
						</small>
						<h1>{user.name}</h1>
						<p>Your staff session is active.</p>
						{user.permissions.includes("catalogue.read") && (
							<Button onClick={() => setShow(true)}>Open catalogue</Button>
						)}
						{user.permissions.includes("team.read") && (
							<Button
								disabled={busy}
								onClick={() => act(async () => setTeam(await request("team")))}
							>
								<UsersRound />
								View team
							</Button>
						)}
						{team.map((member) => (
							<p key={member.name}>
								{member.name} · {member.role}
							</p>
						))}
						<Button
							disabled={busy}
							onClick={() =>
								act(async () => {
									await request("auth/logout", {});
									setTeam([]);
									setUser(undefined);
									refreshBrand().catch(() => {});
								})
							}
						>
							Sign out
							<LogOut />
						</Button>
					</div>
				) : (
					<form onSubmit={submit}>
						<small>
							<LockKeyhole size={15} /> STAFF PORTAL
						</small>
						<h1>Sign in</h1>
						<Link href="/admin">Admin sign in</Link> ·{" "}
						<Link href="/admin?create=1">Create account ↗</Link>
						<div className="guest">
							<Link href="/demo">
								Try demo as guest <ArrowRight size={18} />
							</Link>
							<span>
								No account needed. Explore a read-only sample catalogue.
							</span>
						</div>
						<Field
							label="Work email"
							name="email"
							type="email"
							autoComplete="username"
							required
						/>
						<Field
							label="Password"
							name="password"
							type="password"
							autoComplete="current-password"
							required
						/>
						<Field
							label="Authenticator code (if enabled)"
							name="otp"
							autoComplete="one-time-code"
							inputMode="numeric"
							pattern="[0-9]{6}"
						/>
						<Button type="submit" disabled={busy}>
							Continue <ArrowRight size={19} />
						</Button>
					</form>
				)}
				{error && <p role="alert">{error}</p>}
			</article>
		</main>
	);
}
