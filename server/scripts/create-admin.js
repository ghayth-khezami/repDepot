/**
 * Creates (or updates) the admin account from environment variables — used by the Kubernetes
 * deployment (Helm job) so a fresh database has an account to log into the backoffice.
 *
 *   ADMIN_EMAIL=eya@bebedepot.tn ADMIN_PASSWORD='…' node scripts/create-admin.js
 *
 * Idempotent: running it again only resets the password and keeps the ADMIN role.
 */
const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcryptjs");

async function main() {
  const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || "";
  if (!email || password.length < 8) {
    console.error("ADMIN_EMAIL and ADMIN_PASSWORD (8+ characters) are required.");
    process.exit(1);
  }
  const prisma = new PrismaClient();
  try {
    const hash = await bcrypt.hash(password, 10);
    const user = await prisma.user.upsert({
      where: { email },
      create: { email, password: hash, username: email.split("@")[0], role: "ADMIN", isVerified: true },
      update: { password: hash, role: "ADMIN", isVerified: true },
    });
    console.log(`✅ Admin ready: ${user.email}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error("❌", e.message);
  process.exit(1);
});
