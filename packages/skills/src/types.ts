export interface SkillTemplate {
  name: string;
  description: string;
  instructions: string;
  license?: string;
  metadata?: {
    author?: string;
    version?: string;
  };
}

export interface AgentTool {
  name: string;
  value: string;
  skillsDir: string;
  globalSkillsDir: string;
}
