import { usePathname } from 'expo-router';
import { NotInAppYet } from '../src/components/app/NotInAppYet';

// Every web route without an app screen lands here (see docs/mobile-app.md for the port order).
export default function NotFound() {
  return <NotInAppYet path={usePathname()} />;
}
