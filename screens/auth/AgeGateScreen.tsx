import { useAuth } from '../../hooks';
import { clearParentRequest } from '../../services/parentPermission';
import { AgeGate } from './AgeGate';

/** The age question for someone who already has an account but never answered it. */
export function AgeGateScreen() {
  const { saveAge, signOut } = useAuth();
  return (
    <AgeGate
      onDone={async (age) => {
        await saveAge(age);
        await clearParentRequest();
      }}
      exitLabel="Sign out"
      onExit={() => void signOut()}
    />
  );
}
