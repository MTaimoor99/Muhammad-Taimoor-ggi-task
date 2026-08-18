import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcrypt';
import { PrismaClient } from '../src/generated/prisma/client';
import { FREE_TIER_MESSAGE_LIMIT } from '../src/users/domain/user.entity';

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

const SEED_USER = {
  email: 'demo@ggi-task.dev',
  password: 'password123',
};

async function main() {
  const passwordHash = await bcrypt.hash(SEED_USER.password, 10);

  const user = await prisma.user.upsert({
    where: { email: SEED_USER.email },
    update: {},
    create: {
      email: SEED_USER.email,
      password: passwordHash,
      messages: FREE_TIER_MESSAGE_LIMIT,
      subscriptionType: 'Free',
    },
  });

  console.log('Seeded user:', {
    id: user.id,
    email: user.email,
    messages: user.messages,
    subscriptionType: user.subscriptionType,
  });
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
