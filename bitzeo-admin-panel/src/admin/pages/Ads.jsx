import { Eye, CheckCircle2, TrendingUp, Megaphone } from "lucide-react";
import useDashboardData from "../../hooks/useDashboardData";
import { formatNumber } from "../../utils/helpers";
import PageHeader from "../../components/layout/PageHeader";

export default function Ads() {
  const { data, loading, error } = useDashboardData();
  const monthlyAds = data?.monthlyAds || [];
  const totalImpressions = monthlyAds.reduce(
    (total, month) => total + (Number(month.impressions) || 0),
    0,
  );
  const totalCompleted = monthlyAds.reduce(
    (total, month) => total + (Number(month.completed) || 0),
    0,
  );
  const completionRate =
    totalImpressions > 0
      ? Math.round((totalCompleted / totalImpressions) * 100)
      : 0;

  const stats = [
    {
      label: "Ad impressions",
      value: formatNumber(totalImpressions),
      icon: <Eye size={20} />,
      color: "text-blue-600 bg-blue-50",
    },
    {
      label: "Completed ads",
      value: formatNumber(totalCompleted),
      icon: <CheckCircle2 size={20} />,
      color: "text-emerald-600 bg-emerald-50",
    },
    {
      label: "Completion rate",
      value: `${completionRate}%`,
      icon: <TrendingUp size={20} />,
      color: "text-indigo-600 bg-indigo-50",
    },
  ];

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <PageHeader
        title="Ads"
        subtitle="Monitor ad impressions and completed ad views"
      />

      {error && (
        <div className="rounded-2xl border border-red-100 bg-red-50 p-4 text-sm text-red-600">
          Failed to load ad data.
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {stats.map(({ label, value, icon, color }) => (
          <div
            key={label}
            className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm"
          >
            <div className="flex items-center gap-3">
              <div className={`rounded-xl p-3 ${color}`}>
                {icon}
              </div>
              <div>
                <p className="text-[11px] font-medium text-slate-400">{label}</p>
                <p className="text-2xl font-bold text-slate-800">
                  {loading ? "—" : value}
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold text-slate-800">Monthly ad activity</h2>
          <p className="mt-1 text-xs text-slate-400">
            Last 12 months of ad impressions and completions
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-400">
              <tr>
                <th className="px-5 py-3 font-semibold">Month</th>
                <th className="px-5 py-3 font-semibold">Impressions</th>
                <th className="px-5 py-3 font-semibold">Completed</th>
                <th className="px-5 py-3 font-semibold">Daily average</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="4" className="px-5 py-12 text-center text-sm text-slate-400">
                    Loading ad activity...
                  </td>
                </tr>
              ) : monthlyAds.length === 0 ? (
                <tr>
                  <td colSpan="4" className="px-5 py-12 text-center text-sm text-slate-400">
                    No ad activity available.
                  </td>
                </tr>
              ) : (
                monthlyAds.map((month) => (
                  <tr key={month.month} className="border-t border-slate-100">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
                        <Megaphone size={15} className="text-blue-500" />
                        {month.month}
                      </div>
                    </td>
                    <td className="px-5 py-4 text-sm text-slate-600">
                      {formatNumber(month.impressions || 0)}
                    </td>
                    <td className="px-5 py-4 text-sm text-slate-600">
                      {formatNumber(month.completed || 0)}
                    </td>
                    <td className="px-5 py-4 text-sm text-slate-600">
                      {month.dayAvg || 0}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
