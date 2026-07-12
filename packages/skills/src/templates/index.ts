import { getTrakSkillTemplate } from "./trak-skill.js";
import { getSearchCommandTemplate } from "./search.js";
import { getAnswerCommandTemplate } from "./answer.js";
import { getUpdateProfileCommandTemplate } from "./update-profile.js";

export { getTrakSkillTemplate } from "./trak-skill.js";

export function getSkillTemplates() {
  return [
    { template: { name: "trak-search", description: getSearchCommandTemplate().description, instructions: getSearchCommandTemplate().content }, dirName: "trak-search" },
    { template: { name: "trak-answer", description: getAnswerCommandTemplate().description, instructions: getAnswerCommandTemplate().content }, dirName: "trak-answer" },
    { template: { name: "trak-update-profile", description: getUpdateProfileCommandTemplate().description, instructions: getUpdateProfileCommandTemplate().content }, dirName: "trak-update-profile" },
  ];
}
