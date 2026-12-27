import {Cell, Pie, PieChart, ResponsiveContainer} from 'recharts';

/** The holdings donut on the Allocation tab. */
export default function AllocationPie({slices, colors}: {slices: {name: string; value: number}[]; colors: string[]}) {
  return (
    <ResponsiveContainer height="100%" width="100%">
      <PieChart>
        <Pie data={slices} dataKey="value" innerRadius="66%" isAnimationActive={false} nameKey="name" outerRadius="100%" paddingAngle={1.5} stroke="none">
          {slices.map((s, i) => (
            <Cell fill={colors[i % colors.length]} key={s.name} />
          ))}
        </Pie>
      </PieChart>
    </ResponsiveContainer>
  );
}
