import { useGetSecurityScore, getGetSecurityScoreQueryKey } from "@workspace/api-client-react";
import { Progress } from "@/components/ui/progress";
import { ShieldAlert, CheckCircle2, Shield, Activity } from "lucide-react";

interface SecurityScoreDisplayProps {
  conversationId: number;
}

export function SecurityScoreDisplay({ conversationId }: SecurityScoreDisplayProps) {
  const { data: score, isLoading } = useGetSecurityScore(conversationId, {
    query: { enabled: !!conversationId, queryKey: getGetSecurityScoreQueryKey(conversationId) }
  });

  if (isLoading || !score) return null;

  const getScoreColor = (value: number) => {
    if (value >= 80) return "text-green-500";
    if (value >= 60) return "text-yellow-500";
    return "text-destructive";
  };

  const getProgressColor = (value: number) => {
    if (value >= 80) return "bg-green-500";
    if (value >= 60) return "bg-yellow-500";
    return "bg-destructive";
  };

  return (
    <div className="bg-card border border-border rounded-lg p-6 mb-6">
      <div className="flex items-start justify-between mb-8">
        <div>
          <h3 className="font-mono text-sm text-muted-foreground uppercase tracking-widest mb-1">Overall Security Score</h3>
          <div className="flex items-center gap-3">
            <Shield className={`w-8 h-8 ${getScoreColor(score.overall)}`} />
            <span className={`text-4xl font-mono font-bold ${getScoreColor(score.overall)}`}>{score.overall}</span>
            <span className="text-xl text-muted-foreground font-mono">/ 100</span>
          </div>
        </div>
        <div className="text-right">
          <Badge status={score.overall >= 80 ? "secure" : score.overall >= 60 ? "warning" : "critical"} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-6 mb-8">
        <ScoreBar label="Authentication" value={score.auth} color={getProgressColor(score.auth)} />
        <ScoreBar label="Input Validation" value={score.inputValidation} color={getProgressColor(score.inputValidation)} />
        <ScoreBar label="Configuration" value={score.configuration} color={getProgressColor(score.configuration)} />
        <ScoreBar label="Dependencies" value={score.dependencies} color={getProgressColor(score.dependencies)} />
      </div>

      {score.topFixes && score.topFixes.length > 0 && (
        <div className="pt-6 border-t border-border">
          <h4 className="font-mono text-xs uppercase tracking-widest text-muted-foreground mb-4 flex items-center gap-2">
            <Activity className="w-4 h-4" /> Recommended Fixes
          </h4>
          <ul className="space-y-2">
            {score.topFixes.map((fix, idx) => (
              <li key={idx} className="flex items-start gap-2 text-sm">
                <span className="font-mono text-xs text-muted-foreground mt-0.5">{idx + 1}.</span>
                <span>{fix}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function ScoreBar({ label, value, color }: { label: string, value: number, color: string }) {
  return (
    <div>
      <div className="flex justify-between text-xs font-mono mb-2">
        <span className="text-foreground">{label}</span>
        <span className={color.replace('bg-', 'text-')}>{value}%</span>
      </div>
      <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
        <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

function Badge({ status }: { status: "secure" | "warning" | "critical" }) {
  if (status === "secure") {
    return (
      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-green-500/20 bg-green-500/10 text-green-500 text-xs font-mono uppercase">
        <CheckCircle2 className="w-3.5 h-3.5" /> Secure
      </div>
    );
  }
  if (status === "warning") {
    return (
      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-yellow-500/20 bg-yellow-500/10 text-yellow-500 text-xs font-mono uppercase">
        <ShieldAlert className="w-3.5 h-3.5" /> Needs Attention
      </div>
    );
  }
  return (
    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-destructive/20 bg-destructive/10 text-destructive text-xs font-mono uppercase">
        <ShieldAlert className="w-3.5 h-3.5" /> Critical
    </div>
  );
}
