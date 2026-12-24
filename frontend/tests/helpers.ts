import type { BusinessIdea, User } from "@/lib/types";

export const makeUser = (overrides: Partial<User> = {}): User => ({
  id: "u1",
  name: "Test Person",
  email: "test@example.com",
  role: "USER",
  isActive: true,
  createdAt: "2026-01-01T00:00:00.000Z",
  ...overrides,
});

export const makeIdea = (overrides: Partial<BusinessIdea> = {}): BusinessIdea => ({
  id: "idea1",
  title: "Home bakery",
  slug: "home-bakery",
  summary: "Bake and sell cakes from home.",
  description: "A longer description of a home bakery business.",
  difficulty: "BEGINNER",
  estimatedCostMin: 15000,
  estimatedCostMax: 150000,
  timeToLaunchDays: 21,
  category: "Food",
  isPublished: true,
  createdAt: "2026-01-01T00:00:00.000Z",
  ...overrides,
});
