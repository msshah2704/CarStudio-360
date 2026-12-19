import { z } from "zod";
export const principal = z.strictObject({
	id: z.uuid(),
	org: z.uuid(),
	branch: z.uuid(),
	permissions: z.array(z.string()),
});
export type Principal = z.infer<typeof principal>;
export type Service = "catalogue" | "identity" | "inventory";
export const ports = {
	gateway: 3100,
	identity: 3101,
	catalogue: 3102,
	inventory: 3103,
	worker: 3104,
};
