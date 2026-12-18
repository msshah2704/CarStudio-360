import { z } from "zod";
export const login = z.strictObject({
	email: z.string().trim().toLowerCase().email().max(254),
	password: z.string().min(1).max(128),
	otp: z
		.string()
		.regex(/^\d{6}$/)
		.optional(),
});
