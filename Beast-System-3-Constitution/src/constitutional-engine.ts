// Beast-System-3-Constitution/src/constitutional-engine.ts

// Core types
export type GovernanceScope = 'SYSTEM' | 'MODULE' | 'WORKFLOW' | 'ACTOR';

export interface GovernanceContext {
  id: string;
  scope: GovernanceScope;
  actorId?: string;
  moduleId?: string;
  workflowId?: string;
  timestamp: string;
  payload: Record<string, unknown>;
}

export interface RuleDefinition {
  id: string;
  name: string;
  description: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  tags: string[];
  // LUCR-aligned fairness weight (0–1)
  lucrWeight: number;
  // Trauma-preventive priority (0–1)
  traumaPriority: number;
  // Pure logic: returns true if context violates the rule
  evaluate: (ctx: GovernanceContext) => boolean;
}

export interface Violation {
  id: string;
  ruleId: string;
  contextId: string;
  severity: RuleDefinition['severity'];
  lucrScore: number;
  traumaScore: number;
  createdAt: string;
  details: Record<string, unknown>;
}

export interface RemediationAction {
  id: string;
  name: string;
  description: string;
  // Higher = more trauma-preventive
  traumaWeight: number;
  // Higher = more LUCR-stabilizing
  lucrWeight: number;
  execute: (ctx: GovernanceContext, violation: Violation) => Promise<void>;
}

export interface RemediationPlan {
  id: string;
  violationId: string;
  actions: RemediationAction[];
  createdAt: string;
}

// Immutable audit record
export interface AuditRecord {
  id: string;
  type: 'RULE_EVALUATION' | 'VIOLATION_DETECTED' | 'REMEDIATION_EXECUTED';
  contextId: string;
  ruleId?: string;
  violationId?: string;
  remediationPlanId?: string;
  timestamp: string;
  data: Record<string, unknown>;
  // Hash for immutability anchoring (can be bound to chain later)
  integrityHash: string;
}

// Simple hash helper (placeholder for real crypto)
function computeIntegrityHash(input: unknown): string {
  const json = JSON.stringify(input);
  let hash = 0;
  for (let i = 0; i < json.length; i++) {
    const chr = json.charCodeAt(i);
    hash = (hash << 5) - hash + chr;
    hash |= 0;
  }
  return `HASH_${Math.abs(hash)}`;
}

// Audit trail engine
export class AuditTrail {
  private records: AuditRecord[] = [];

  public record(entry: Omit<AuditRecord, 'id' | 'integrityHash'>): AuditRecord {
    const full: AuditRecord = {
      ...entry,
      id: `audit_${this.records.length + 1}`,
      integrityHash: computeIntegrityHash(entry),
    };
    this.records.push(full);
    return full;
  }

  public getAll(): AuditRecord[] {
    return [...this.records];
  }

  public findByContext(contextId: string): AuditRecord[] {
    return this.records.filter(r => r.contextId === contextId);
  }
}

// Constitutional rule engine
export class ConstitutionalRuleEngine {
  private rules: RuleDefinition[] = [];

  public registerRule(rule: RuleDefinition): void {
    this.rules.push(rule);
  }

  public listRules(): RuleDefinition[] {
    return [...this.rules];
  }

  public evaluateContext(ctx: GovernanceContext): {
    violations: Violation[];
    evaluatedRules: RuleDefinition[];
  } {
    const violations: Violation[] = [];
    const evaluatedRules: RuleDefinition[] = [];

    for (const rule of this.rules) {
      const violated = rule.evaluate(ctx);
      evaluatedRules.push(rule);

      if (violated) {
        const lucrScore = rule.lucrWeight;
        const traumaScore = rule.traumaPriority;

        const violation: Violation = {
          id: `violation_${ctx.id}_${rule.id}`,
          ruleId: rule.id,
          contextId: ctx.id,
          severity: rule.severity,
          lucrScore,
          traumaScore,
          createdAt: new Date().toISOString(),
          details: {
            ruleName: rule.name,
            description: rule.description,
            tags: rule.tags,
          },
        };

        violations.push(violation);
      }
    }

    return { violations, evaluatedRules };
  }
}

// Resolution + remediation engine
export class RemediationEngine {
  private actions: RemediationAction[] = [];

  public registerAction(action: RemediationAction): void {
    this.actions.push(action);
  }

  public listActions(): RemediationAction[] {
    return [...this.actions];
  }

  // Simple strategy: choose actions that maximize traumaWeight + lucrWeight
  public buildPlan(violation: Violation): RemediationPlan {
    const sorted = [...this.actions].sort((a, b) => {
      const scoreA = a.traumaWeight + a.lucrWeight;
      const scoreB = b.traumaWeight + b.lucrWeight;
      return scoreB - scoreA;
    });

    const selected = sorted.slice(0, 3); // top 3 actions by combined weight

    return {
      id: `plan_${violation.id}`,
      violationId: violation.id,
      actions: selected,
      createdAt: new Date().toISOString(),
    };
  }

  public async executePlan(
    ctx: GovernanceContext,
    violation: Violation,
    plan: RemediationPlan,
    auditTrail: AuditTrail
  ): Promise<void> {
    for (const action of plan.actions) {
      await action.execute(ctx, violation);

      auditTrail.record({
        type: 'REMEDIATION_EXECUTED',
        contextId: ctx.id,
        violationId: violation.id,
        remediationPlanId: plan.id,
        timestamp: new Date().toISOString(),
        data: {
          actionId: action.id,
          actionName: action.name,
        },
      });
    }
  }
}

// Unified constitutional enforcement engine
export class ConstitutionalEnforcementEngine {
  private readonly rules: ConstitutionalRuleEngine;
  private readonly remediation: RemediationEngine;
  private readonly audit: AuditTrail;

  constructor(
    rulesEngine?: ConstitutionalRuleEngine,
    remediationEngine?: RemediationEngine,
    auditTrail?: AuditTrail
  ) {
    this.rules = rulesEngine ?? new ConstitutionalRuleEngine();
    this.remediation = remediationEngine ?? new RemediationEngine();
    this.audit = auditTrail ?? new AuditTrail();
  }

  public getRuleEngine(): ConstitutionalRuleEngine {
    return this.rules;
  }

  public getRemediationEngine(): RemediationEngine {
    return this.remediation;
  }

  public getAuditTrail(): AuditTrail {
    return this.audit;
  }

  // Main entry point: enforce constitution on a governance context
  public async enforce(ctx: GovernanceContext): Promise<{
    violations: Violation[];
    plans: RemediationPlan[];
  }> {
    const evaluation = this.rules.evaluateContext(ctx);

    this.audit.record({
      type: 'RULE_EVALUATION',
      contextId: ctx.id,
      ruleId: undefined,
      violationId: undefined,
      remediationPlanId: undefined,
      timestamp: new Date().toISOString(),
      data: {
        evaluatedRuleIds: evaluation.evaluatedRules.map(r => r.id),
        violationCount: evaluation.violations.length,
      },
    });

    const plans: RemediationPlan[] = [];

    for (const violation of evaluation.violations) {
      this.audit.record({
        type: 'VIOLATION_DETECTED',
        contextId: ctx.id,
        ruleId: violation.ruleId,
        violationId: violation.id,
        remediationPlanId: undefined,
        timestamp: new Date().toISOString(),
        data: {
          severity: violation.severity,
          lucrScore: violation.lucrScore,
          traumaScore: violation.traumaScore,
        },
      });

      const plan = this.remediation.buildPlan(violation);
      plans.push(plan);

      await this.remediation.executePlan(ctx, violation, plan, this.audit);
    }

    return {
      violations: evaluation.violations,
      plans,
    };
  }
}

// Example: bootstrap with a simple trauma-preventive rule and remediation
export function createDefaultConstitutionalEngine(): ConstitutionalEnforcementEngine {
  const rules = new ConstitutionalRuleEngine();
  const remediation = new RemediationEngine();
  const audit = new AuditTrail();

  // Example rule: prevent high-risk actions without explicit consent flag
  rules.registerRule({
    id: 'rule_high_risk_requires_consent',
    name: 'High-Risk Actions Require Explicit Consent',
    description:
      'Any high-risk governance action must include an explicit consent flag in the payload.',
    severity: 'CRITICAL',
    tags: ['trauma-preventive', 'ethical', 'consent'],
    lucrWeight: 0.9,
    traumaPriority: 1.0,
    evaluate: (ctx: GovernanceContext) => {
      const riskLevel = ctx.payload['riskLevel'];
      const consent = ctx.payload['consentGiven'];
      return riskLevel === 'HIGH' && consent !== true;
    },
  });

  // Example remediation: downgrade action and notify actor
  remediation.registerAction({
    id: 'action_downgrade_and_notify',
    name: 'Downgrade Action and Notify Actor',
    description:
      'Automatically downgrade the action to a safe level and notify the actor for explicit consent.',
    traumaWeight: 0.9,
    lucrWeight: 0.8,
    execute: async (ctx: GovernanceContext, violation: Violation) => {
      // Placeholder: integrate with workflows / interface layer
      console.log(
        `[Remediation] Downgrading action for context ${ctx.id} due to violation ${violation.id}`
      );
    },
  });

  return new ConstitutionalEnforcementEngine(rules, remediation, audit);
}
