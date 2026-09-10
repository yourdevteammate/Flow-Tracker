import { supabase } from "@/integrations/supabase/client";

/**
 * Project templates. Built-in ("system") templates belong to no organization
 * and are read-only everywhere; custom templates are organization-scoped by
 * RLS. Writes go through SECURITY DEFINER routines that re-check the caller.
 */

export interface TemplateTask {
  title: string;
  description?: string | null;
  priority?: string | null;
}

export interface TemplateSection {
  name: string;
  tasks?: TemplateTask[];
}

export interface TemplateStructure {
  sections: TemplateSection[];
}

export interface ProjectTemplateRow {
  id: string;
  organizationId: string | null;
  name: string;
  description: string | null;
  isSystem: boolean;
  structure: TemplateStructure;
  createdAt: string;
}

function normalizeStructure(value: unknown): TemplateStructure {
  const raw = (value ?? {}) as { sections?: unknown };
  const sections = Array.isArray(raw.sections) ? raw.sections : [];
  return {
    sections: sections
      .map((s) => {
        const section = (s ?? {}) as { name?: unknown; tasks?: unknown };
        const tasks = Array.isArray(section.tasks) ? section.tasks : [];
        return {
          name: typeof section.name === "string" ? section.name : "",
          tasks: tasks
            .map((t) => {
              const task = (t ?? {}) as { title?: unknown; priority?: unknown };
              return {
                title: typeof task.title === "string" ? task.title : "",
                priority: typeof task.priority === "string" ? task.priority : null,
              };
            })
            .filter((t) => t.title.length > 0),
        };
      })
      .filter((s) => s.name.length > 0),
  };
}

export const BLANK_TEMPLATE_NAME = "Blank";
export const PM_TEMPLATE_NAME = "Project Management";

export async function fetchProjectTemplates(
  organizationId: string,
): Promise<ProjectTemplateRow[]> {
  const { data, error } = await supabase
    .from("project_templates")
    .select("id, organization_id, name, description, is_system, structure, created_at")
    .or(`is_system.eq.true,organization_id.eq.${organizationId}`)
    .is("deleted_at", null)
    .order("is_system", { ascending: false })
    .order("name", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    id: row.id,
    organizationId: row.organization_id,
    name: row.name,
    description: row.description,
    isSystem: row.is_system,
    structure: normalizeStructure(row.structure),
    createdAt: row.created_at,
  }));
}

export interface CreateFromTemplateInput {
  workspaceId: string;
  name: string;
  templateId: string | null;
  description?: string | null;
  teamId?: string | null;
  clientId?: string | null;
  ownerMembershipId?: string | null;
  memberIds?: string[];
  visibility?: "workspace" | "private";
  startDate?: string | null;
  dueDate?: string | null;
}

export async function createProjectFromTemplate(
  input: CreateFromTemplateInput,
): Promise<string> {
  const { data, error } = await supabase.rpc("create_project_from_template", {
    p_workspace_id: input.workspaceId,
    p_name: input.name.trim(),
    p_template_id: input.templateId,
    p_description: input.description ?? null,
    p_team_id: input.teamId ?? null,
    p_client_id: input.clientId ?? null,
    p_owner_membership_id: input.ownerMembershipId ?? null,
    p_member_ids: input.memberIds ?? [],
    p_visibility: input.visibility ?? "workspace",
    p_start_date: input.startDate ?? null,
    p_due_date: input.dueDate ?? null,
    p_color: null,
    p_estimated_minutes: null,
  } as never);
  if (error) throw new Error(error.message);
  return (data as unknown as { project_id: string }).project_id;
}

export async function saveProjectAsTemplate(input: {
  projectId: string;
  name: string;
  description?: string | null;
  includeTasks?: boolean;
}): Promise<string> {
  const { data, error } = await supabase.rpc("create_project_template_from_project", {
    p_project_id: input.projectId,
    p_name: input.name.trim(),
    p_description: input.description ?? null,
    p_include_tasks: input.includeTasks ?? true,
  } as never);
  if (error) throw new Error(error.message);
  return (data as unknown as { template_id: string }).template_id;
}

/** Custom templates only — system templates are read-only and RLS refuses. */
export async function deleteProjectTemplate(templateId: string): Promise<void> {
  const { error } = await supabase.from("project_templates").delete().eq("id", templateId);
  if (error) throw new Error(error.message);
}
