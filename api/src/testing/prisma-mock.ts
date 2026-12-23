import { vi, type Mock } from 'vitest';

// A fake PrismaService for unit tests: every model method is a vi.fn() that
// returns undefined until a test says otherwise, for example
//   prisma.event.findUnique.mockResolvedValue(event)
// No database, no network: a unit test checks the service's own logic only.
type ModelMock = Record<
  | 'findUnique'
  | 'findUniqueOrThrow'
  | 'findMany'
  | 'create'
  | 'update'
  | 'updateMany'
  | 'delete'
  | 'count',
  Mock
>;

function model(): ModelMock {
  return {
    findUnique: vi.fn(),
    findUniqueOrThrow: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    delete: vi.fn(),
    count: vi.fn(),
  };
}

export function createPrismaMock() {
  const prisma = {
    event: model(),
    booking: model(),
    user: model(),
    // $transaction(fn) calls fn with the same mock as `tx`;
    // $transaction([...]) just waits for the array of queries
    $transaction: vi.fn(async (arg: unknown) =>
      typeof arg === 'function' ? arg(prisma) : Promise.all(arg as unknown[]),
    ),
  };
  return prisma;
}

export type PrismaMock = ReturnType<typeof createPrismaMock>;
