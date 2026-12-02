import RoleModel from "../models/role.model.js";
import { DEFAULT_ROLES, ROLE_UPGRADES, LATEST_ROLE_VERSION } from "../permissions.js";

/**
 * 1. Creates any default role that does not exist yet (already up to date).
 * 2. Applies each ROLE_UPGRADE once to built-in roles created earlier,
 *    adding only the new permissions. Existing edits are never undone.
 */
export async function ensureDefaultRoles() {
  try {
    const operations = DEFAULT_ROLES.map((role) => ({
      updateOne: {
        filter: { slug: role.slug },
        update: {
          $setOnInsert: {
            name: role.name,
            slug: role.slug,
            description: role.description,
            permissions: [...new Set(role.permissions)],
            isSystem: true,
            isActive: true,
            seedVersion: LATEST_ROLE_VERSION,
          },
        },
        upsert: true,
      },
    }));

    const result = await RoleModel.bulkWrite(operations);
    if (result.upsertedCount > 0) {
      console.log(`ERP: created ${result.upsertedCount} default role(s)`);
    }

    for (const upgrade of ROLE_UPGRADES) {
      const notYet = { isSystem: true, $or: [{ seedVersion: { $lt: upgrade.version } }, { seedVersion: { $exists: false } }] };
      const pending = await RoleModel.countDocuments(notYet);
      if (!pending) continue;

      for (const [slug, permissions] of Object.entries(upgrade.add)) {
        await RoleModel.updateOne({ ...notYet, slug }, { $addToSet: { permissions: { $each: permissions } } });
      }
      await RoleModel.updateMany(notYet, { $set: { seedVersion: upgrade.version } });
      console.log(`ERP: upgraded ${pending} built-in role(s) to permission version ${upgrade.version}`);
    }
  } catch (error) {
    console.error("ERP: failed to create default roles:", error?.message || error);
  }
}
