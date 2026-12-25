import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";

// The world name and appearance a signed-in wizard owns. Profiles are written only
// here, with the service role, so a client cannot bypass the uniqueness check or
// claim another account's record. Reads stay scoped to the owner by data.user_id.
const ProfileInput = z.object({
  display_name: z.string().trim().min(1).max(16),
  wizard_code: z.string().regex(/^wiz1\d{7}$/).or(z.literal("")).optional(),
  pet_id: z.string().max(16).optional(),
  mount_id: z.string().max(16).optional(),
  owned_pets: z.array(z.string().max(16)).max(16).optional(),
  owned_mounts: z.array(z.string().max(16)).max(16).optional(),
  level: z.number().int().min(1).max(99).optional(),
  xp: z.number().int().min(0).max(10_000_000).optional(),
});

export const getMyProfile = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const rows = await context.getBase44().entities.PlayerProfile.filter({ user_id: context.user.id });
    return rows[0] ?? null;
  });

export const saveMyProfile = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(ProfileInput)
  .handler(async ({ data, context }) => {
    const admin = context.getBase44().asServiceRole;
    const nameKey = data.display_name.toLowerCase();
    const holders = await admin.entities.PlayerProfile.filter({ name_key: nameKey });
    if (holders.some((row) => row.user_id !== context.user.id)) {
      return { ok: false, reason: "name_taken" };
    }
    const mine = await admin.entities.PlayerProfile.filter({ user_id: context.user.id });
    const payload = { ...data, user_id: context.user.id, name_key: nameKey };
    if (mine[0]) {
      return { ok: true, profile: await admin.entities.PlayerProfile.update(mine[0].id, payload) };
    }
    return { ok: true, profile: await admin.entities.PlayerProfile.create(payload) };
  });