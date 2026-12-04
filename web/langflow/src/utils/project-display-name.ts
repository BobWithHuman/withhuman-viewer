import { PROJECT_NAME } from "@/withhuman/flow/sessions";
import { L } from "@/withhuman/i18n/lang";
import type { FolderType, ProjectListType } from "@/pages/MainPage/entities";

type ProjectNameTranslator = (
  key: "project.ownedBy",
  options: { name: string; owner: string },
) => string;

export const getProjectDisplayName = (
  project: Pick<FolderType, "id" | "name" | "owner_username" | "is_owner">,
  t: ProjectNameTranslator,
): string => {
  if (project.is_owner !== false || !project.owner_username) {
    // WithHuman's one project is its record: named in the language picked.
    return project.name === PROJECT_NAME ? L("기록", "Record") : project.name;
  }

  return t("project.ownedBy", {
    name: project.name,
    owner: project.owner_username,
  });
};

export const getDefaultProjectId = (
  projects: ProjectListType[],
  defaultProjectName: string,
): string | undefined => {
  return (
    projects.find(
      (project) => project.is_owner && project.name === defaultProjectName,
    ) ??
    projects.find((project) => project.is_owner) ??
    projects.find((project) => project.name === defaultProjectName) ??
    projects[0]
  )?.id;
};
