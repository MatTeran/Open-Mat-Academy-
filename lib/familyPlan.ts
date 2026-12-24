import AsyncStorage from '@react-native-async-storage/async-storage';

/** Who's training, answered while signing up and saved to the gym once they join. */
export interface FamilyPlan {
  trains: boolean;
  kids: string[];
}

const key = (userId: string) => `@my-gi/family-plan/${userId}`;

export async function rememberPlan(userId: string, plan: FamilyPlan): Promise<void> {
  try {
    await AsyncStorage.setItem(key(userId), JSON.stringify(plan));
  } catch {
    // They can still add their kids in Profile.
  }
}

export async function rememberedPlan(userId: string): Promise<FamilyPlan | null> {
  try {
    const saved = await AsyncStorage.getItem(key(userId));
    return saved ? (JSON.parse(saved) as FamilyPlan) : null;
  } catch {
    return null;
  }
}

export async function forgetPlan(userId: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(key(userId));
  } catch {
    // Saving the same plan twice is harmless.
  }
}
