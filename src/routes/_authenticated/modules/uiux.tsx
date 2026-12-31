import { createFileRoute } from '@tanstack/react-router';
import { StoredModule } from '@/components/stored-module';
export const Route = createFileRoute('/_authenticated/modules/uiux')({
  component: () => <StoredModule module="uiux" title="UI / UX" />,
});
