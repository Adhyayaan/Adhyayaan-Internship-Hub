CREATE INDEX "learning_enrollment_cohort" ON "learning_enrollments" USING btree ("course_id","hours","created_at");--> statement-breakpoint
CREATE INDEX "learning_practice_attempts_user_created" ON "learning_practice_attempts" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "learning_study_teaching_user_course_created" ON "learning_study_teaching" USING btree ("user_id","course_id","created_at");--> statement-breakpoint
CREATE INDEX "learning_work_logs_user_date" ON "learning_work_logs" USING btree ("user_id","date","id");--> statement-breakpoint
CREATE INDEX "learning_work_logs_enrollment_date" ON "learning_work_logs" USING btree ("enrollment_id","date");