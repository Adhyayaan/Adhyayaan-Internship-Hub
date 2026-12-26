import { Linking } from 'react-native';
import { router } from 'expo-router';
import { ExternalLink } from 'lucide-react-native';
import { ORIGIN } from '../../lib/api';
import { Button } from '../../ui/Button';
import { Empty, PageHeader } from '../../ui/bits';
import { Screen } from '../../ui/Screen';

/**
 * Shown for a web page that has not been rebuilt in the app yet (docs/mobile-app.md tracks them).
 * It says so plainly and offers the same page on the website: never a fake or empty imitation.
 */
export function NotInAppYet({ path, title = 'Coming to the app' }: { path: string; title?: string }) {
  return (
    <Screen>
      <PageHeader kicker="Adhyayaan app" title={title} />
      <Empty
        title="Not in the app yet"
        body="We are rebuilding this page for the app. Until then, you can open it on the Adhyayaan website with the same account."
        action={<>
          <Button icon={ExternalLink} onPress={() => Linking.openURL(`${ORIGIN}${path}`)}>Open on the website</Button>
          {router.canGoBack() ? <Button variant="outline" onPress={() => router.back()}>Go back</Button> : null}
        </>}
      />
    </Screen>
  );
}
