// The names and texts of a V5 project: its slug, its channel name, the channel instructions and the
// first message to the Product Lead. The two texts are agent prompts from the `/init-project` skill
// of the kongCowork harness, not interface text: the team reads them in Vietnamese.

import type { HarnessProjectMode } from "@openbot/contracts/team-protocol/harness-project-v1";

/** The slug `add_project.py` keys a project by: ASCII letters, digits and dashes. */
export function harnessProjectSlug(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 64);
}

export function harnessChannelName(name: string): string {
  return `${name.trim()} · V5`;
}

/**
 * The channel instructions of the `/init-project` skill, with the project folder and the repositories
 * the team works in. A folder that holds repositories is read-only for the team; the repositories are not.
 */
export function harnessChannelInstructions(
  name: string,
  slug: string,
  folder: string,
  repos: readonly string[] = [],
): string {
  const inside = repos.filter((repo) => repo !== folder);
  return [
    `Kênh của project ${name.trim()} (V5, harness project ${slug}).`,
    inside.length
      ? `Thư mục dự án: ${folder} — chỉ đọc (tài liệu, hướng dẫn). Repo làm việc: ${inside.join(", ")}.`
      : `Repo làm việc: ${folder}.`,
    "Đọc AGENTS.md / CLAUDE.md của dự án (nếu có) trước khi làm.",
    "Product Lead nhận mọi tin không gọi tên ai và tự trả lời câu hỏi, thảo luận thông thường; chỉ giao Design (UI/prototype), Engineering (triển khai khi có task) hoặc Quality (phản biện, kiểm chứng độc lập) khi thật sự cần chuyên môn. Chỉ một agent trả lời mỗi yêu cầu. Câu hỏi không phải yêu cầu triển khai; không sửa code khi người dùng chỉ thảo luận.",
    "Việc sửa repo đi qua harness (kch delegate, kch verify). Thay đổi chưa commit đang có trong repo: giữ nguyên, không commit, stash, reset hay ghi đè.",
  ].join("\n");
}

/** The first message to the Product Lead: read-only onboarding, or idea discovery for a new product. */
export function harnessKickoff(
  mode: HarnessProjectMode,
  name: string,
  repo: string,
  repos: readonly string[] = [],
): string {
  const title = name.trim();
  if (mode === "new")
    return `Dự án mới: ${title}. Repo: ${repo} (gần như trống). Product Lead: chào người dùng, hỏi ý tưởng sản phẩm và phát triển yêu cầu cùng họ bằng skill v5-product-discovery. Chưa viết code.`;
  const where = repos.filter((path) => path !== repo);
  const target = where.length ? `Thư mục dự án: ${repo}; repo: ${where.join(", ")}` : `Repo: ${repo}`;
  return `Project Onboarding cho ${title}. ${target}. Chỉ đọc, không sửa code. Dùng skill v5-project-onboarding-and-sync: khảo sát nghiệp vụ, tính năng, UI/UX, kiến trúc, codebase, dependency; ghi vào product model với bằng chứng, tách hành vi hiện tại (--as-is), yêu cầu trong tài liệu, suy luận (--inferred) và đề xuất; lưu baseline commit; báo tóm tắt và các quyết định cần chốt.`;
}
