import AsyncStorage from '@react-native-async-storage/async-storage';

const PARENT_KEY = '@my-gi/signup-parent';

/** Remember that this person signed up as a parent, for right after they join. */
export async function setParentFlag(isParent: boolean): Promise<void> {
  try {
    if (isParent) {
      await AsyncStorage.setItem(PARENT_KEY, '1');
    } else {
      await AsyncStorage.removeItem(PARENT_KEY);
    }
  } catch {
    // Only a shortcut; they can still add kids from Profile.
  }
}

/** True once after a parent joins their gym. */
export async function takeParentFlag(): Promise<boolean> {
  try {
    const value = await AsyncStorage.getItem(PARENT_KEY);
    if (value) {
      await AsyncStorage.removeItem(PARENT_KEY);
    }
    return value === '1';
  } catch {
    return false;
  }
}
