// Maintenance Schedule: the homeowner's tasks, with Create Schedule and Record Service.
import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { appController, type TaskSummary } from '../api/appController';
import { ServerUnreachableError } from '../api/http';
import { Alert, ServerNotice } from '../components/Notice';
import { MSG } from '../messages';
import { toDisplayDate } from '../util/dates';

export function MaintenanceScheduleScreen() {
  const location = useLocation();
  const notice = (location.state ?? {}) as { notice?: string; highlight?: string };
  const [tasks, setTasks] = useState<TaskSummary[] | null>(null);
  const [down, setDown] = useState(false);

  const load = useCallback(async () => {
    setDown(false);
    try {
      setTasks(await appController.getTasks());
    } catch (error) {
      if (error instanceof ServerUnreachableError) setDown(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section aria-labelledby="schedule-title">
      <h1 id="schedule-title">{MSG.schedule.title}</h1>
      {notice.notice && <Alert kind="success">{notice.notice}</Alert>}
      {down && <ServerNotice onRetry={() => void load()} />}
      <div className="actions actions-top">
        <Link to="/schedule/new" className="btn btn-primary">{MSG.schedule.createSchedule}</Link>
        <Link to="/schedule/record" className="btn btn-secondary">{MSG.schedule.recordService}</Link>
      </div>
      {tasks !== null && tasks.length === 0 && <p className="lead">{MSG.schedule.empty}</p>}
      {tasks !== null && tasks.length > 0 && (
        <table className="task-table">
          <caption>{MSG.schedule.intro}</caption>
          <thead>
            <tr>
              <th scope="col">{MSG.schedule.colAppliance}</th>
              <th scope="col">{MSG.schedule.colDescription}</th>
              <th scope="col">{MSG.schedule.colNextDue}</th>
              <th scope="col">{MSG.schedule.colPriority}</th>
            </tr>
          </thead>
          <tbody>
            {tasks.map((task) => (
              <tr key={task.taskId} className={task.taskId === notice.highlight ? 'row-new' : undefined}>
                <td data-label={MSG.schedule.colAppliance}>{task.applianceName}</td>
                <td data-label={MSG.schedule.colDescription}>
                  {task.description}
                  <span className="cell-note">
                    {' '}
                    ({task.frequencyDays} {MSG.schedule.days})
                  </span>
                </td>
                <td data-label={MSG.schedule.colNextDue}>{toDisplayDate(task.nextDueDate)}</td>
                <td data-label={MSG.schedule.colPriority}>
                  <span className={`priority priority-${task.priority.toLowerCase()}`}>{task.priority}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
