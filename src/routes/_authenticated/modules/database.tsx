import { createFileRoute } from '@tanstack/react-router';
import { StoredModule } from '@/components/stored-module';
export const Route = createFileRoute('/_authenticated/modules/database')({
  component: () => <StoredModule module="database" title="Database" />,
});
