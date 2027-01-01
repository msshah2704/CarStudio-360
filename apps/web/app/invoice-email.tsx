import { useState } from "react";
import { z } from "zod";
import { pdfFile } from "./document-pdf";
import { download } from "./reports";
import { api } from "./studio-api";

// RFC 2045 base64 lines are at most 76 characters. Encode in multiples of
// three bytes so only the last line can have padding.
async function emailDraft(pdf: File, recipient: string, number: string) {
	const bytes = new Uint8Array(await pdf.arrayBuffer());
	const boundary = "invoice-" + crypto.randomUUID();
	const filename = "invoice-" + number + ".pdf";
	const lines = [
		"X-Unsent: 1",
		"To: " + recipient,
		"Subject: Invoice " + number,
		"MIME-Version: 1.0",
		'Content-Type: multipart/mixed; boundary="' + boundary + '"',
		"",
		"--" + boundary,
		'Content-Type: text/plain; charset="utf-8"',
		"",
		"Hello,",
		"",
		"Please find your invoice attached.",
		"",
		"--" + boundary,
		'Content-Type: application/pdf; name="' + filename + '"',
		'Content-Disposition: attachment; filename="' + filename + '"',
		"Content-Transfer-Encoding: base64",
		"",
	];
	for (let i = 0; i < bytes.length; i += 57)
		lines.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 57))));
	lines.push("--" + boundary + "--", "");
	return new File([lines.join("\r\n")], "invoice-" + number + ".eml", {
		type: "message/rfc822",
	});
}

type Prepared = {
	file: File;
	recipient: string;
	draft: File;
	shareable: boolean;
};
export function InvoiceEmail({ id }: { id: string }) {
	const [prepared, set] = useState<Prepared>();
	const [busy, wait] = useState(false);
	const [error, report] = useState("");
	async function prepare() {
		wait(true);
		report("");
		try {
			const { document, entries } = await api("operations/document", { id });
			if (document?.id !== id || document.kind !== "invoice") throw Error();
			const file = pdfFile(document, entries);
			const number =
				document.number.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 100) ||
				"invoice";
			const email = z.email().max(254).safeParse(document.snapshot?.email);
			const recipient = email.success ? email.data : "";
			const draft = await emailDraft(file, recipient, number);
			set({
				file,
				recipient,
				draft,
				shareable:
					!!navigator.share && !!navigator.canShare?.({ files: [file] }),
			});
		} catch {
			report(
				"Could not prepare the invoice. Check your admin session and try again.",
			);
		} finally {
			wait(false);
		}
	}
	// A separate tap keeps sharing inside the browser's user activation window.
	async function share() {
		if (!prepared) return;
		report("");
		try {
			await navigator.share({
				files: [prepared.file],
				title: prepared.file.name,
			});
		} catch (e) {
			if (!(e instanceof DOMException && e.name === "AbortError"))
				report("Sharing is unavailable. Download the email draft instead.");
		}
	}
	return (
		<div className="invoiceEmail">
			{!prepared ? (
				<button type="button" onClick={prepare} disabled={busy}>
					{busy ? "Preparing PDF…" : "Prepare invoice email"}
				</button>
			) : (
				<>
					<p>
						{prepared.recipient
							? "To: " + prepared.recipient
							: "No valid customer email on file. Enter the recipient in your mail app."}
					</p>
					<p>Attached: {prepared.file.name}</p>
					<div className="choices">
						<button
							type="button"
							onClick={() => download(prepared.draft.name, prepared.draft)}
						>
							Download email with PDF
						</button>
						{prepared.shareable && (
							<button type="button" onClick={share}>
								Share PDF
							</button>
						)}
						<button
							type="button"
							className="quiet"
							onClick={() => {
								set(undefined);
								report("");
							}}
						>
							Close
						</button>
					</div>
					<p>
						Open the .eml file in your mail app. If it opens for reading, choose
						Forward and check the recipient and attachment before sending.
					</p>
					{prepared.shareable && (
						<p>
							With Share PDF, choose your mail app and enter the recipient
							there.
						</p>
					)}
				</>
			)}
			{error && <p role="alert">{error}</p>}
		</div>
	);
}
