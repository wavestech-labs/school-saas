import { Queue, Worker, Job } from 'bullmq';
import IORedis from 'ioredis';
import { NotificationJobInput } from '@school-saas/contracts';

const REDIS_HOST = process.env.REDIS_HOST || 'localhost';
const REDIS_PORT = Number(process.env.REDIS_PORT) || 6379;

let connection: IORedis | null = null;
let notificationQueue: Queue | null = null;
let notificationWorker: Worker | null = null;

function getConnection(): IORedis {
  if (!connection) {
    connection = new IORedis({
      host: REDIS_HOST,
      port: REDIS_PORT,
      maxRetriesPerRequest: null,
      lazyConnect: true,
    });
  }
  return connection;
}

export const QUEUE_NAME = 'school-notifications';

export function getNotificationQueue(): Queue {
  if (!notificationQueue) {
    notificationQueue = new Queue(QUEUE_NAME, {
      connection: getConnection(),
    });
  }
  return notificationQueue;
}

export interface DispatchedNotification {
  id: string;
  type: string;
  recipientPhone?: string;
  recipientUserId?: string;
  title: string;
  body: string;
  dispatchedAt: string;
  status: 'DELIVERED' | 'FAILED';
}

export const dispatchedNotificationLog: DispatchedNotification[] = [];

export function startNotificationWorker(): Worker {
  if (!notificationWorker) {
    notificationWorker = new Worker(
      QUEUE_NAME,
      async (job: Job<NotificationJobInput>) => {
        const { type, recipientPhone, recipientUserId, title, body } = job.data;
        const record: DispatchedNotification = {
          id: job.id || `notif-${Date.now()}`,
          type,
          recipientPhone,
          recipientUserId,
          title,
          body,
          dispatchedAt: new Date().toISOString(),
          status: 'DELIVERED',
        };
        dispatchedNotificationLog.push(record);
        return record;
      },
      { connection: getConnection() }
    );
  }
  return notificationWorker;
}

export async function enqueueNotification(
  input: NotificationJobInput
): Promise<string> {
  const queue = getNotificationQueue();
  const job = await queue.add(input.type, input, {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 1000,
    },
    removeOnComplete: 100,
    removeOnFail: 500,
  });

  return job.id || 'unknown';
}

export async function closeNotificationServices() {
  if (notificationWorker) {
    await notificationWorker.close();
    notificationWorker = null;
  }
  if (notificationQueue) {
    await notificationQueue.close();
    notificationQueue = null;
  }
  if (connection) {
    await connection.quit();
    connection = null;
  }
}
