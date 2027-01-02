"use client";
import { ArrowRight, LayoutDashboard, LogOut, Search } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useEffect, useEffectEvent, useState } from "react";
import { FeatureBoundary } from "./boundary";
import { PublicHeader } from "./public-header";
import { Branding, Wordmark } from "./branding";
import Catalogue from "./catalogue";
import { Configurator } from "./configurator";
import { Inventory } from "./inventory-panel";
import RouteLoading from "./loading";
import { StaffCustomers } from "./staff-customers";
import { api } from "./studio-api";
import { ContactLinks, type Live, SiteEditor, StudioInfo } from "./studio-info";
import { refreshBrand, studioName, useBrand } from "./studio-name";
import { Vehicles } from "./vehicles";
import "./portals.css";
import "./garage.css";
import "./operations.css";
import "./responsive.css";
import "./section-title.css";
import "./workspace.css";
import "./dashboards.css";
import "./customer-entry.css";
import "./customer-pages.css";
import { Operations } from "./operations";
import { Referrals } from "./referrals";
import { CustomerAccount, Reviews } from "./reviews";
import { headings, Inbox, Quotes, Settings, Tasks } from "./showroom";
import { StudioLinks } from "./studio-links";
import { Menu, X, ShieldCheck } from "lucide-react";
import { Workspace, WorkspaceTitle } from "./workspace";

const titles = {
	admin: "Admin",
	staff: "Staff",
	customer: "Customer",
	showroom: "Showroom",
	about: "About Us",
	contact: "Contact Us",
	gallery: "Gallery",
	reviews: "Reviews",
};
type Kind = keyof typeof titles;
const publicMenu: Kind[] = [
	"showroom",
	"about",
	"contact",
	"gallery",
	"reviews",
];
const adminMenu: Kind[] = [...publicMenu, "customer", "staff", "admin"];
const staffMenu: Kind[] = [...publicMenu, "staff"];
type User = {
	competition?: boolean;
	features?: string[];
	canOrder?: boolean;
	email: string;
	role: string;
	permissions: string[];
	showroom: string;
	name: string;
};
type Account = {
	self: boolean;
	enrolled: boolean;
	id: string;
	kind: string;
	role: string;
	active: boolean;
	email: string;
	name: string;
};
function values(e: FormEvent<HTMLFormElement>) {
	e.preventDefault();
	return Object.fromEntries(new FormData(e.currentTarget)) as Record<
		string,
		string
	>;
}
export default function Portal({ kind }: { kind: Kind }) {
	const [user, setUser] = useState<User>(),
		[create, setCreate] = useState(false),
		[ownerOpen, allowOwner] = useState(false),
		[busy, lock] = useState(true),
		[error, report] = useState(""),
		[message, notify] = useState("");
	const [siteOpen, setSiteOpen] = useState(false);
	const [revision, bump] = useState(0),
		[editing, editAccount] = useState(""),
		[otpOpen, showOtp] = useState(false),
		[accounts, directory] = useState<Account[]>([]),
		[query, search] = useState(""),
		[ticket, show] = useState<{ kind: string; email: string; code: string }>(),
		[view, setView] = useState("products");
	const brand = useBrand();
	const [live, site] = useState<Live>([]);
	useEffect(() => {
		let ignore = false;
		function sync() {
			api("cms/public")
				.then((data) => {
					if (!ignore && Array.isArray(data)) site(data);
				})
				.catch(() => {});
		}
		sync();
		window.addEventListener("site-updated", sync);
		return () => {
			ignore = true;
			window.removeEventListener("site-updated", sync);
		};
	}, []);
	const contact = live.find((r) => r.id === "contact")?.data;
	const isAdmin =
		user?.role !== "Customer" && user?.permissions.includes("accounts.manage");
	const publicPage = publicMenu.includes(kind);
	const admin = isAdmin && !publicPage;
	const [ready, loaded] = useState(false);
	const customer = user?.role === "Customer";
	const menu = isAdmin ? adminMenu : !user || customer ? publicMenu : staffMenu;
	const home = isAdmin ? "admin" : customer ? "customer" : "staff";
	const activeKind = kind;
	const allowed = user?.permissions.includes("customers.invite");
	async function run(fn: () => Promise<void>) {
		lock(true);
		report("");
		notify("");
		try {
			await fn();
		} catch (e) {
			const status = e instanceof Error ? e.message : "";
			report(
				(
					{
						400: "Check the form fields and try again.",
						401: "Check your sign-in details or sign in again if your session expired.",
						403:
							create && kind === "admin"
								? "Owner registration has closed. Sign in with your existing account."
								: create
									? "Check the invited email and code. Codes expire after 24 hours and work once."
									: "You do not have access to this action.",
						409:
							create || view === "password"
								? "This email is already in use. Choose a different address."
								: view === "access"
									? "Check for a duplicate email or changed account. Keep at least one active Owner."
									: "This account already exists or the product changed. Sign in or refresh.",
						429: "Too many attempts. Try again in a minute.",
					} as Record<string, string>
				)[status] ?? "Service unavailable. Please retry.",
			);
		} finally {
			lock(false);
		}
	}
	function refresh() {
		bump((n) => n + 1);
	}
	async function load(signedIn?: User) {
		const u: User = signedIn ?? (await api("me"));
		const manager = u.permissions.includes("accounts.manage");
		if (
			!publicPage &&
			((kind === "admin" && !manager) ||
				(kind === "staff" && u.role === "Customer"))
		) {
			location.replace(u.role === "Customer" ? "/customer" : "/staff");
			return false;
		}
		setUser(u);
		refreshBrand().catch(() => {});
		const section = new URLSearchParams(location.search).get("section");
		const initial =
			kind === "staff"
				? "employees"
				: kind === "customer"
					? "customers"
					: "overview";
		const valid = [
			...Object.keys(headings),
			"overview",
			"products",
			"vehicles",
			"employees",
			"customers",
			"billing",
			"jobs",
			"website",
			"branding",
			"reviews",
			"configure",
			"staff",
			"password",
			"access",
		];
		const next =
			manager && !publicPage
				? section && valid.includes(section)
					? section
					: initial
				: kind === "staff" &&
						section &&
						["myCustomers", "reviews", "tasks", "inbox", "quotes"].includes(
							section,
						)
					? section
					: "configure";
		setView(next);
		if (next === "access") directory(await api("accounts"));
		return true;
	}
	const initialize = useEffectEvent(() => {
		const registration =
			new URLSearchParams(location.search).get("create") === "1";
		if (kind === "staff" && registration)
			window.history.replaceState(null, "", "/staff");
		setCreate(kind === "customer" && registration);
		run(async () => {
			try {
				const signedIn = await load().catch((e) => {
					if (String(e) !== "Error: 401") throw e;
					return undefined;
				});
				if (kind === "admin" && signedIn !== false) {
					const { available } = await api("auth/owner");
					allowOwner(available);
					if (registration && available) {
						setUser(undefined);
						setCreate(true);
					}
					if (registration && !available) {
						window.history.replaceState(null, "", "/admin");
						notify("Owner registration is complete. Sign in to continue.");
					}
				}
			} finally {
				loaded(true);
			}
		});
	});
	useEffect(() => {
		initialize();
	}, []);
	function sign(e: FormEvent<HTMLFormElement>) {
		const data = values(e);
		if (create && kind === "customer") {
			data.code = data.code.trim().toLowerCase();
			if (!/^[a-f0-9]{24}$/.test(data.code)) {
				report(
					"Paste the 24-character invitation code generated for your email by the studio.",
				);
				return;
			}
		}
		run(async () => {
			if (create) {
				if (kind === "admin") {
					await api("auth/owner", data);
					allowOwner(false);
					setCreate(false);
					window.history.replaceState(null, "", "/admin");
					await load();
					return;
				}
				await api("auth/register", { ...data, kind });
				setCreate(false);
				window.history.replaceState(null, "", `/${kind}`);
			}
			const result = await api(
				kind === "customer" ? "auth/customer" : "auth/login",
				{
					email: data.email,
					password: data.password,
					otp: data.otp || undefined,
				},
			);
			await load(result.user);
		});
	}
	function go(key: string) {
		setView(key);
		if (!admin && kind === "staff")
			window.history.replaceState(
				null,
				"",
				["myCustomers", "reviews", "tasks", "inbox", "quotes"].includes(key)
					? "/staff?section=" + key
					: "/staff",
			);
		if (admin && key !== "manage")
			window.history.replaceState(null, "", `/${kind}?section=${key}`);
	}
	const readable = user?.permissions.includes("catalogue.read");
	const has = (key: string) => user?.features?.includes(key);
	const actions = [
		...(admin && has("referrals")
			? [["referrals", "Referral management"]]
			: []),
		...(has("tasks") ? [["tasks", admin ? "Workshop tasks" : "My tasks"]] : []),
		...(has("notifications") ? [["inbox", "Notifications"]] : []),
		...(admin && has("notifications")
			? [["settings", "Notification settings"]]
			: []),
		...(has("quotes") && user?.canOrder ? [["quotes", "Quotations"]] : []),
		...(admin ? [["overview", "Overview"]] : []),
		["configure", "Customize"],
		["reviews", "Reviews & feedback"],
		...(!admin && kind === "staff" ? [["myCustomers", "Customers"]] : []),
		...(readable ? [["products", "Inventory"]] : []),
		...(admin
			? [
					["vehicles", "Vehicles"],
					["website", "Website content"],
					["branding", "Branding"],
					["employees", "Staff directory"],
					["customers", "Customers"],
					["billing", "Billing"],
					["jobs", "Jobs"],
					["staff", "Create staff account"],
				]
			: []),
		...(allowed ? [["access", admin ? "Accounts" : "Invite customer"]] : []),
		...(readable
			? [
					["password", admin ? "Email and password" : "Change password"],
					["manage", admin ? "Manage catalogue" : "Catalogue"],
				]
			: []),
	];
	function navigate(key: string) {
		if (key === "access") return access();
		go(key);
		if (key === "products") refresh();
		report("");
		notify("");
	}
	function access() {
		go("access");
		show(undefined);
		report("");
		notify("");
		if (admin) run(async () => directory(await api("accounts")));
	}
	if (user && view === "manage") {
		const back = () => {
			go("products");
			refresh();
		};
		return (
			<FeatureBoundary back={back}>
				<Catalogue
					permissions={
						admin
							? user.permissions
							: user.permissions.filter(
									(p) => p !== "catalogue.write" && p !== "price.edit",
								)
					}
					showroom={studioName(user.showroom)}
					back={back}
				/>
			</FeatureBoundary>
		);
	}
	const shared = publicPage || (kind === "customer" && !user);
	const staffIdentity =
		user && !customer ? (
			<span className="staffIdentity">
				<b>{user.name}</b>
				<small>
					{user.competition ? "Competition" : isAdmin ? "Admin" : "Staff"}
				</small>
			</span>
		) : null;
	const sessionControls = user ? (
		<div className="row sessionActions">
			{!customer && has("notifications") && (
				<Inbox compact admin={!!isAdmin} onOpen={() => setSiteOpen(false)} />
			)}
			<Link
				href={`/${home}`}
				title="Return to dashboard"
				aria-label={`Return to dashboard for ${user.name}`}
				onClick={() => {
					if (home === kind && admin) navigate("overview");
				}}
			>
				<LayoutDashboard size={18} />
				{staffIdentity}
				<span>
					{customer
						? "My account"
						: user.name + " · " + (isAdmin ? "Admin" : user.role)}
				</span>
			</Link>
			<button
				aria-label="Sign out"
				type="button"
				className="quiet"
				onClick={() =>
					run(async () => {
						await api("auth/logout", {}).catch((e) => {
							if (e.message !== "401") throw e;
						});
						location.replace(`/${home}`);
					})
				}
			>
				<span>Sign out</span> <LogOut size={16} />
			</button>
		</div>
	) : null;
	const body = (
		<div
			className={user || publicPage ? "studio garage" : "studio"}
			data-collection={
				(publicPage && kind !== "showroom") || (customer && kind === "customer")
					? kind
					: undefined
			}
		>
			{!shared && (
				<header className="portalHeader">
					<Link href="/">
						<Wordmark />
					</Link>
					<button
						type="button"
						aria-label="Site menu"
						className="quiet portalToggle"
						aria-expanded={siteOpen}
						aria-controls="portalMenu"
						onClick={() => setSiteOpen(!siteOpen)}
					>
						{siteOpen ? <X /> : <Menu />}
					</button>
					<nav
						id="portalMenu"
						data-open={siteOpen}
						aria-label="Main menu"
						onKeyDown={(event) => {
							if (event.key === "Escape") {
								setSiteOpen(false);
								event.currentTarget.parentElement
									?.querySelector<HTMLButtonElement>(".portalToggle")
									?.focus();
							}
						}}
					>
						{ready && <Link href="/">Home</Link>}
						{ready &&
							menu.map((k) => (
								<Link
									key={k}
									className={activeKind === k ? "current" : ""}
									aria-current={activeKind === k ? "page" : undefined}
									href={
										user && !isAdmin && !customer && k === "customer"
											? "/staff?section=myCustomers"
											: `/${k}`
									}
									onClick={(event) => {
										setSiteOpen(false);
										if (
											user &&
											!admin &&
											kind === "staff" &&
											k === "customer"
										) {
											event.preventDefault();
											navigate("myCustomers");
											return;
										}
										if (admin && kind === k)
											navigate(
												k === "staff"
													? "employees"
													: k === "customer"
														? "customers"
														: "overview",
											);
									}}
								>
									{titles[k]}
								</Link>
							))}
					</nav>
					{sessionControls}
				</header>
			)}
			{!ready ? (
				<RouteLoading />
			) : kind === "reviews" ? (
				<>
					<div className="collectionCover">
						<small>Customer stories</small>
						<h1>Reviews</h1>
						<p>Hear from drivers about their completed installations.</p>
					</div>
					<Reviews mode="public" />
				</>
			) : kind === "showroom" ? (
				<Configurator
					immersive
					features={user?.features}
					demo={!user}
					canOrder={user?.canOrder}
				/>
			) : kind === "about" || kind === "gallery" || kind === "contact" ? (
				<StudioInfo page={kind} live={live} />
			) : user && !admin && kind === "customer" ? (
				<>
					{customer ? (
						<CustomerAccount
							quotes={has("quotes")}
							alerts={has("notifications") && has("free-alerts")}
						/>
					) : (
						<Configurator features={user?.features} canOrder={user.canOrder} />
					)}
				</>
			) : !user ? (
				<div className={kind === "customer" ? "entry customerEntry" : "entry"}>
					<div className="scene">
						<small>
							{kind === "customer" ? (
								"01　/　Light study"
							) : (
								<>
									{brand.name}　 /　 {kind.toUpperCase()}
								</>
							)}
						</small>
						<h2>
							{kind === "customer" ? "Light in motion." : "Your workspace."}
						</h2>
					</div>
					<form
						onSubmit={sign}
						className="login"
						key={create ? "registration" : "login"}
					>
						<small>
							{kind === "customer"
								? "Customer account"
								: kind.toUpperCase() + " PORTAL"}
						</small>
						<h1>
							{create
								? kind === "admin"
									? "Create admin account"
									: "Create customer account"
								: "Sign in"}
						</h1>
						<p>
							{create
								? kind === "admin"
									? "Choose the email and password you’ll use to manage your studio."
									: "Use the email and invitation code provided by your studio."
								: kind === "staff"
									? "Use the email and password your admin gave you."
									: kind === "customer"
										? "View your vehicles, invoices and service history."
										: `Continue with your ${kind} account.`}
						</p>
						{create && (
							<label>
								Full name
								<input
									name="name"
									autoComplete="name"
									required
									maxLength={80}
								/>
							</label>
						)}
						<label>
							Email address
							<input
								type="email"
								name="email"
								autoComplete="username"
								required
							/>
						</label>
						{create && kind === "customer" && (
							<label>
								Invitation code
								<input
									name="code"
									required
									type="password"
									autoComplete="off"
									placeholder="Paste the 24-character code"
									onChange={() => report("")}
								/>
							</label>
						)}
						<label>
							Password{create ? " · 12 characters minimum" : ""}
							<input
								name="password"
								type="password"
								minLength={create ? 12 : 1}
								maxLength={128}
								required
								autoComplete={create ? "new-password" : "current-password"}
							/>
						</label>
						{!create &&
							kind !== "customer" &&
							(otpOpen ? (
								<label>
									Authenticator code
									<input
										name="otp"
										inputMode="numeric"
										pattern="[0-9]{6}"
										autoComplete="one-time-code"
									/>
								</label>
							) : (
								<button
									className="switch"
									type="button"
									onClick={() => showOtp(true)}
								>
									Use authenticator code
								</button>
							))}
						{message && <p role="status">{message}</p>}
						{error && <p role="alert">{error}</p>}
						<button type="submit" disabled={busy}>
							{create ? "Create account" : "Sign in"}
							<ArrowRight size={18} />
						</button>
						{(kind === "customer" || ownerOpen) && (
							<button
								type="button"
								className="switch"
								onClick={() => {
									setCreate(!create);
									window.history.replaceState(
										null,
										"",
										create ? `/${kind}` : `/${kind}?create=1`,
									);
									report("");
								}}
							>
								{create ? "Already registered? Sign in" : "Create account"}
							</button>
						)}
					</form>
				</div>
			) : (
				<Workspace
					identity={staffIdentity}
					view={view}
					actions={customer ? [] : actions}
					navigate={navigate}
					extra={
						<>
							{admin && ownerOpen && (
								<Link
									href="/admin?create=1"
									onClick={() => {
										setUser(undefined);
										setCreate(true);
										report("");
										notify("");
									}}
								>
									Create account
								</Link>
							)}
						</>
					}
				>
					<div className="workspaceHeading">
						{view !== "configure" && (
							<WorkspaceTitle
								view={view}
								studio={
									studioName(user.showroom) +
									" / " +
									(customer ? "CUSTOMER" : admin ? "ADMIN" : "STAFF")
								}
							>
								{headings[view] ??
									(view === "reviews"
										? "Reviews & feedback"
										: view === "overview"
											? "Dashboard"
											: view === "employees"
												? "Staff"
												: view === "customers" || view === "myCustomers"
													? "Customers"
													: view === "branding"
														? "Branding"
														: view === "website"
															? "Website content"
															: view === "billing"
																? "Billing"
																: view === "jobs"
																	? "Work orders"
																	: view === "vehicles"
																		? "Vehicle directory"
																		: view === "staff"
																			? "Create staff account"
																			: view === "password"
																				? admin
																					? "Email and password"
																					: "Change password"
																				: view === "access"
																					? "Account access"
																					: customer
																						? "Your collection"
																						: "Product inventory")}
							</WorkspaceTitle>
						)}
					</div>
					{error && (
						<p role="alert">
							{error} <Link href={`/${kind}`}>Reload ↗</Link>
						</p>
					)}
					{message && <p role="status">{message}</p>}
					{headings[view] && !actions.some(([k]) => k === view) ? (
						<div className="sectionEmpty">
							<ShieldCheck aria-hidden="true" />
							<p>This section is unavailable.</p>
							<Link href={admin ? "/admin" : "/staff"}>
								Return to dashboard
							</Link>
						</div>
					) : view === "inbox" ? (
						<>
							<p className="inboxAccount">
								Signed in as <b>{user.name}</b> · {user.showroom}
							</p>
							{user.competition && (
								<p className="demoWarning">
									Competition account · Client assignments go to your client
									showroom login. Sign out and switch accounts to see them.
								</p>
							)}
							<Inbox
								admin={!!admin}
								alerts={!user.competition && has("free-alerts")}
							/>
						</>
					) : view === "settings" && admin ? (
						<Settings alerts={has("free-alerts")} />
					) : view === "tasks" ? (
						<Tasks admin={!!admin} />
					) : view === "quotes" ? (
						<Quotes />
					) : view === "referrals" && admin ? (
						<Referrals financial={!!has("commissions")} />
					) : view === "reviews" && !customer ? (
						<Reviews mode={admin ? "admin" : "staff"} />
					) : view === "myCustomers" &&
						kind === "staff" &&
						!admin &&
						!customer ? (
						<StaffCustomers />
					) : admin && view === "branding" ? (
						<Branding />
					) : admin && view === "website" ? (
						<SiteEditor />
					) : admin &&
						["overview", "employees", "customers", "billing", "jobs"].includes(
							view,
						) ? (
						<Operations
							key={view}
							mode={view}
							create={() => go("staff")}
							invite={access}
						/>
					) : view === "vehicles" && admin ? (
						<Vehicles />
					) : view === "configure" ? (
						<>
							<Configurator
								features={user?.features}
								canOrder={user.canOrder}
							/>
						</>
					) : view === "staff" && admin ? (
						<form
							className="accountForm"
							key="staff"
							onSubmit={(e) => {
								const data = values(e);
								run(async () => {
									await api("accounts/staff", data);
									go("access");
									show(undefined);
									notify(
										`Staff account created for ${data.email}. They can sign in at /staff with the password you chose.`,
									);
									directory(await api("accounts"));
								});
							}}
						>
							<p>
								Choose a password and share it privately with the staff member.
								They can change it after signing in.
							</p>
							<label>
								Full name
								<input required name="name" maxLength={80} autoComplete="off" />
							</label>
							<label>
								Staff email
								<input required name="email" type="email" autoComplete="off" />
							</label>
							<label>
								Password · 12 characters minimum
								<input
									required
									name="password"
									type="password"
									autoComplete="new-password"
									minLength={12}
									maxLength={128}
								/>
							</label>
							<button type="submit" disabled={busy}>
								Save staff account
							</button>
						</form>
					) : view === "password" ? (
						<form
							key="password"
							className="accountForm"
							onSubmit={(e) => {
								const data = values(e);
								if (data.password !== data.confirm) {
									report("The new passwords do not match.");
									return;
								}
								if (data.password === data.current) {
									report("Choose a different password.");
									return;
								}
								const email = admin
									? data.email.trim().toLowerCase()
									: user.email;
								if (!data.password && email === user.email) {
									report("Enter a different email or a new password.");
									return;
								}
								run(async () => {
									await api("accounts/password", {
										current: data.current,
										email: admin ? email : undefined,
										password: data.password || undefined,
									});
									setUser({ ...user, email });
									go("products");
									notify(
										admin
											? `Login saved. Use ${email} next time. Other sessions have been signed out.`
											: "Password changed. Other sessions have been signed out.",
									);
								});
							}}
						>
							{admin && (
								<>
									<p>
										Use your business email or Gmail address. Choose a separate
										{brand.name} password. Leave the new password fields blank
										to keep your current password.
									</p>
									<label>
										Login email
										<input
											name="email"
											type="email"
											defaultValue={user.email}
											required
											maxLength={254}
											autoComplete="username"
										/>
									</label>
								</>
							)}
							<label>
								Current password
								<input
									required
									name="current"
									type="password"
									autoComplete="current-password"
								/>
							</label>
							<label>
								New password · 12 characters minimum
								<input
									required={!admin}
									name="password"
									type="password"
									autoComplete="new-password"
									minLength={12}
									maxLength={128}
								/>
							</label>
							<label>
								Confirm new password
								<input
									required={!admin}
									name="confirm"
									type="password"
									autoComplete="new-password"
								/>
							</label>
							<button type="submit" disabled={busy}>
								{admin ? "Save login details" : "Save password"}
							</button>
						</form>
					) : view === "access" ? (
						<>
							<form
								className="invite"
								onSubmit={(e) => {
									const data = values(e);
									show(undefined);
									run(async () => {
										const result = await api("accounts/invite", data);
										show({
											kind: data.kind,
											email: data.email,
											code: result.code,
										});
									});
								}}
							>
								<input type="hidden" name="kind" value="customer" />
								<label>
									Customer Email address
									<input required type="email" name="email" />
								</label>
								<button disabled={busy} type="submit">
									Generate customer code
								</button>
							</form>
							{ticket && (
								<div className="ticket" role="status">
									<div>
										{ticket.kind} · {ticket.email}
									</div>
									<code>{ticket.code}</code>
									<button
										type="button"
										className="quiet"
										onClick={async () => {
											try {
												await navigator.clipboard.writeText(ticket.code);
												notify("Invitation code copied");
											} catch {
												report("Select and copy the invitation code manually.");
											}
										}}
									>
										Copy code
									</button>
									<div>
										Registration link ·{" "}
										<a
											href={`/${ticket.kind}?create=1`}
										>{`/${ticket.kind}?create=1`}</a>
									</div>
								</div>
							)}
							<p className="note">
								Share the code privately. It works once, for the specified
								email, within 24 hours. The recipient chooses Create account in
								their portal.
							</p>
							{admin && (
								<>
									<label className="find">
										<Search size={18} />
										<input
											type="search"
											placeholder="Search staff and customers"
											value={query}
											onChange={(e) => search(e.target.value)}
										/>
									</label>
									{accounts
										.filter((a) =>
											[a.name, a.email, a.role, a.kind]
												.join(" ")
												.toLowerCase()
												.includes(query.toLowerCase()),
										)
										.map((a) => (
											<div className="row member" key={a.id}>
												<div>
													<h3>
														{a.name} · {a.role}
														{a.self ? " (you)" : ""}
														{!a.active ? " · Archived" : ""}
													</h3>
													{a.email}
												</div>
												<div className="choices">
													<button
														type="button"
														className="quiet"
														disabled={busy}
														onClick={() =>
															editAccount(editing === a.id ? "" : a.id)
														}
													>
														{editing === a.id ? "Cancel" : "Edit account"}
													</button>
													{!a.self && a.role !== "Studio Admin" && (
														<button
															type="button"
															className="quiet"
															disabled={busy}
															onClick={() => {
																if (
																	a.active &&
																	!confirm(
																		`Remove ${a.name}'s access and sign them out? Their history will be preserved.`,
																	)
																)
																	return;
																run(async () => {
																	await api("accounts/toggle", {
																		id: a.id,
																		kind: a.kind,
																		active: !a.active,
																	});
																	editAccount("");
																	directory(await api("accounts"));
																	notify(
																		a.active
																			? "Account archived. Access revoked."
																			: "Account restored.",
																	);
																});
															}}
														>
															{a.active ? "Delete access" : "Restore access"}
														</button>
													)}
												</div>
												{editing === a.id && (
													<form
														style={{ width: "100%" }}
														onSubmit={(e) => {
															const data = values(e);
															if (
																data.role &&
																data.role !== a.role &&
																!confirm(
																	`Change ${a.name} from ${a.role} to ${data.role} and sign them out?`,
																)
															)
																return;
															run(async () => {
																await api("accounts/toggle", {
																	id: a.id,
																	kind: a.kind,
																	previousRole: a.role,
																	role: a.role,
																	...data,
																});
																editAccount("");
																directory(await api("accounts"));
																notify("Account updated.");
																if (a.self) location.reload();
															});
														}}
													>
														<div className="fields">
															<label>
																Full name
																<input
																	name="name"
																	required
																	maxLength={80}
																	defaultValue={a.name}
																/>
															</label>
															<label>
																Login email
																<input
																	name="email"
																	type="email"
																	required
																	readOnly={a.self}
																	defaultValue={a.email}
																/>
															</label>
															{a.enrolled &&
																!a.self &&
																a.role !== "Studio Admin" && (
																	<label>
																		Role
																		<select name="role" defaultValue={a.role}>
																			{Array.from(
																				new Set([
																					a.role,
																					"Owner",
																					"Administrator",
																				]),
																			).map((r) => (
																				<option key={r}>{r}</option>
																			))}
																		</select>
																	</label>
																)}
														</div>
														{a.self && (
															<p>
																Change your login email under Email and
																password.
															</p>
														)}
														<button type="submit" disabled={busy}>
															Save account
														</button>
													</form>
												)}
											</div>
										))}
								</>
							)}
						</>
					) : (
						<Inventory key={revision} admin={Boolean(admin)} />
					)}
				</Workspace>
			)}
			{ready && publicPage && kind !== "showroom" && (
				<StudioLinks page={kind} />
			)}
			{ready && contact && publicPage && (
				<footer className="siteFoot">
					<b>{contact.address}</b>
					<p>{contact.hours}</p>
					<ContactLinks contact={contact} />
				</footer>
			)}
		</div>
	);
	return shared ? (
		<>
			<div className="homeSite publicTop">
				<PublicHeader
					dashboard={!ready ? undefined : user ? home : null}
					actions={
						sessionControls && (
							<div className="studio garage publicSession">
								{sessionControls}
							</div>
						)
					}
				/>
			</div>
			{body}
		</>
	) : (
		body
	);
}
