import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {useServerFn} from '@tanstack/react-start';
import {getJiraDemo,changeJiraDemo} from '@/lib/connections.functions';
import {Button} from '@/components/ui/button';

export function JiraDemo({projectId,canManage}:{projectId:string;canManage:boolean}){
 const get=useServerFn(getJiraDemo),change=useServerFn(changeJiraDemo),qc=useQueryClient();
 const query=useQuery({queryKey:['jira-demo',projectId],queryFn:()=>get({data:{project_id:projectId}})});
 const mutation=useMutation({mutationFn:(action:'load'|'remove')=>change({data:{project_id:projectId,action}}),onSuccess:()=>qc.invalidateQueries({queryKey:['jira-demo',projectId]})});
 return <section className="space-y-3 rounded-lg border border-dashed p-4" aria-label="Jira demonstration">
  <h3 className="font-semibold">Jira demo — sample data</h3>
  <p className="text-sm text-muted-foreground">Explore example issues without a Jira account. Samples are saved locally and kept separate from real imports. This does not connect to Jira or verify live synchronisation.</p>
  {canManage&&<div className="flex gap-2"><Button variant="outline" disabled={mutation.isPending} onClick={()=>mutation.mutate('load')}>Load demo issues</Button><Button variant="outline" disabled={mutation.isPending||!query.data?.records.length} onClick={()=>mutation.mutate('remove')}>Remove demo issues</Button></div>}
  {(query.error||mutation.error)&&<p role="alert">{query.error?.message||mutation.error?.message}</p>}
  {query.isPending?<p>Loading demo...</p>:!query.data?.records.length?<p className="text-sm">No demo issues loaded.</p>:<div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Sample issue</th><th className="p-2">Type</th><th className="p-2">Status</th><th className="p-2">Priority</th></tr></thead><tbody>{query.data.records.map(row=><tr key={row.id} className="border-t"><td className="p-2">{row.issue_key}: {row.title}</td><td className="p-2">{row.issue_type}</td><td className="p-2">{row.status}</td><td className="p-2">{row.priority}</td></tr>)}</tbody></table></div>}
 </section>;
}
