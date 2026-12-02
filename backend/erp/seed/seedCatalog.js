import CategoryModel from "../models/category.model.js";
import ApprovalRuleModel from "../models/approvalRule.model.js";
import RoleModel from "../models/role.model.js";
import { APPROVAL_TYPES, CURRENT_PHASE } from "../approvalTypes.js";
import { slugify } from "../utils/codes.js";

// Main category -> sub-categories, from the ERP specification.
const CATEGORY_TREE = [
  {
    name: "Tiles", code: "TIL", productType: "tile",
    children: [
      ["Ceramic Tiles", "CER"], ["Vitrified Tiles", "VIT"], ["Porcelain Tiles", "POR"],
      ["Double Charge Tiles", "DCH"], ["Full Body Tiles", "FBD"], ["GVT Tiles", "GVT"],
      ["PGVT Tiles", "PGV"], ["Digital Wall Tiles", "DWL"], ["Floor Tiles", "FLR"],
      ["Parking Tiles", "PRK"], ["Outdoor Tiles", "OUT"],
    ],
  },
  {
    name: "Marble & Stone", code: "STN", productType: "stone",
    children: [["Marble", "MRB"], ["Granite", "GRN"], ["Natural Stone", "NST"], ["Quartz", "QTZ"]],
  },
  {
    name: "Sanitary Ware", code: "SAN", productType: "sanitary",
    children: [
      ["Wash Basins", "WBS"], ["Water Closets", "WCL"], ["Wall Hung Toilets", "WHT"],
      ["One Piece Toilets", "OPT"], ["Two Piece Toilets", "TPT"], ["Urinals", "URN"], ["Bathtubs", "BTB"],
    ],
  },
  {
    name: "Bath & Kitchen Fittings", code: "FIT", productType: "sanitary",
    children: [
      ["Bathroom Accessories", "ACC"], ["Shower Systems", "SHW"], ["Faucets and Taps", "FCT"],
      ["Kitchen Sinks", "KSK"], ["Pipes and Fittings", "PIP"],
    ],
  },
  {
    name: "Installation Materials", code: "INS", productType: "general",
    children: [["Adhesives", "ADH"], ["Grouts", "GRT"], ["Tile Trims", "TRM"], ["Construction Materials", "CON"]],
  },
];

async function upsertCategory({ name, code, productType, parent = null, sortOrder }) {
  const slug = slugify(name);
  await CategoryModel.updateOne(
    { slug },
    { $setOnInsert: { name, slug, code, productType, parent, sortOrder, isActive: true } },
    { upsert: true }
  );
  return CategoryModel.findOne({ slug });
}

/**
 * Creates the default categories and approval rules if they are missing.
 * Never overwrites anything an admin has changed.
 */
export async function ensureCatalogDefaults() {
  try {
    // Only seed categories on a fresh catalog, so deliberate removals are respected.
    if ((await CategoryModel.estimatedDocumentCount()) === 0) {
      for (const [i, main] of CATEGORY_TREE.entries()) {
        const parent = await upsertCategory({ ...main, sortOrder: i });
        for (const [j, [name, code]] of main.children.entries()) {
          await upsertCategory({ name, code, productType: main.productType, parent: parent._id, sortOrder: j });
        }
      }
      console.log("ERP: created default product categories");
    }

    const activeTypes = APPROVAL_TYPES.filter((t) => t.phase <= CURRENT_PHASE);

    // Spec workflow: purchase requests are reviewed by the Purchase Manager, then the Super Admin.
    const purchaseManager = await RoleModel.findOne({ slug: "purchase-manager" }).select("_id").lean();
    const defaultLevels = (type) =>
      type === "purchase.request" && purchaseManager
        ? [
          { label: "Purchase Manager review", approverRoles: [purchaseManager._id], minAmount: 0 },
          { label: "Super Admin", approverRoles: [], minAmount: 0 },
        ]
        : [{ label: "Super Admin", approverRoles: [], minAmount: 0 }];
    const result = await ApprovalRuleModel.bulkWrite(
      activeTypes.map((t) => ({
        updateOne: {
          filter: { type: t.type },
          update: {
            $setOnInsert: {
              type: t.type,
              requiresApproval: true,
              autoApproveSuperAdmin: true,
              allowSelfApproval: false,
              levels: defaultLevels(t.type),
            },
          },
          upsert: true,
        },
      }))
    );
    if (result.upsertedCount > 0) console.log(`ERP: created ${result.upsertedCount} default approval rule(s)`);
  } catch (error) {
    console.error("ERP: failed to create catalog defaults:", error?.message || error);
  }
}
