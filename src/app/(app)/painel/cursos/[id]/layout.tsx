import { requireAuth } from "@/lib/auth/current";
import { loadManagedCourse } from "@/server/course-access";
import { approvalInfo, COURSE_STATUS } from "@/server/courses";
import { can } from "@/lib/rbac/context";
import { formatDateTime } from "@/lib/format";
import { Alert, Badge } from "@/components/ui";
import { ApprovalPanel, CourseTabs, CourseStatusBar } from "./tabs";

export default async function CourseLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const ctx = await requireAuth();
  const { id } = await params;
  const course = await loadManagedCourse(ctx, id);
  const review = await approvalInfo(course);
  const canApprove = can(ctx, "courses.approve");
  const tone = { DRAFT: "amber", PUBLISHED: "green", ARCHIVED: "gray" } as const;
  return (
    <>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">{course.code}</p>
          <h1 className="truncate text-2xl font-bold tracking-tight">{course.title}</h1>
          <div className="mt-1"><Badge tone={tone[course.status]}>{COURSE_STATUS[course.status]}</Badge>{review.requestedAt && <span className="ml-1"><Badge tone="brand">Aguardando aprovação</Badge></span>}</div>
          {course.status === "PUBLISHED" && <p className="mt-1 text-xs text-muted">{review.approvedAt ? `Aprovado por ${review.approvedBy ?? "usuário removido"} em ${formatDateTime(review.approvedAt)}` : "Publicado antes de existir o registro de aprovação"}</p>}
        </div>
        <CourseStatusBar courseId={course.id} status={course.status} canApprove={canApprove} inReview={!!review.requestedAt} />
      </div>
      {review.requestedAt && <div className="mb-4"><Alert>Enviado para aprovação{review.requestedBy ? ` por ${review.requestedBy}` : ""} em {formatDateTime(review.requestedAt)}.{canApprove ? "" : " Você será avisado quando houver uma decisão."}</Alert></div>}
      {review.note && <div className="mb-4"><Alert>Devolvido para ajustes: {review.note}</Alert></div>}
      {canApprove && course.status !== "PUBLISHED" && <ApprovalPanel courseId={course.id} inReview={!!review.requestedAt} />}
      <CourseTabs courseId={course.id} />
      <div className="mt-6">{children}</div>
    </>
  );
}
