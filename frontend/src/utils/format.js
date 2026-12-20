import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime.js';
import 'dayjs/locale/vi.js';

dayjs.extend(relativeTime);
dayjs.locale('vi');

export const formatRelativeTime = (dateString) => {
  if (!dateString) return '';
  return dayjs(dateString).fromNow();
};

export const formatNumber = (num) => {
  if (num == null) return '0';
  const parsed = Number(num);
  if (isNaN(parsed)) return '0';
  
  if (parsed >= 1000000) return (parsed / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (parsed >= 1000) return (parsed / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
  return parsed.toString();
};
