import { requireAuth } from "@/lib/auth/current";
import { loadManagedCourse } from "@/server/course-access";
import { COURSE_STATUS } from "@/server/courses";
import { Badge } from "@/components/ui";
import { CourseTabs, CourseStatusBar } from "./tabs";

export default async function CourseLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const ctx = await requireAuth();
  const { id } = await params;
  const course = await loadManagedCourse(ctx, id);
  const tone = { DRAFT: "amber", PUBLISHED: "green", ARCHIVED: "gray" } as const;
  return (
    <>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">{course.code}</p>
          <h1 className="truncate text-2xl font-bold tracking-tight">{course.title}</h1>
          <div className="mt-1"><Badge tone={tone[course.status]}>{COURSE_STATUS[course.status]}</Badge></div>
        </div>
        <CourseStatusBar courseId={course.id} status={course.status} />
      </div>
      <CourseTabs courseId={course.id} />
      <div className="mt-6">{children}</div>
    </>
  );
}
