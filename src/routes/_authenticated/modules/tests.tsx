import { createFileRoute } from '@tanstack/react-router';
import { StoredModule } from '@/components/stored-module';
export const Route = createFileRoute('/_authenticated/modules/tests')({
  component: () => <StoredModule module="tests" title="Test Cases" />,
});
