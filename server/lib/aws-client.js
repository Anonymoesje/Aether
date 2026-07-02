// Experimental. Allocates carbon using AWS-Direct telemetry: Lambda duration,
// EC2 CPUUtilization, ECS CPU and Memory utilisation. Only the static
// implementation of the workbench is thoroughly tested.

const { CloudWatchClient, GetMetricStatisticsCommand } = require('@aws-sdk/client-cloudwatch');
const { LambdaClient,     GetFunctionConfigurationCommand } = require('@aws-sdk/client-lambda');
const { ECSClient,        DescribeServicesCommand,
        DescribeTaskDefinitionCommand }                    = require('@aws-sdk/client-ecs');

const STATISTIC_AVG = 'Average';
const LAMBDA_DEFAULT_CPU_PERCENT = 90;
const MIN_PERIOD_S = 60;
const MAX_PERIOD_S = 86400;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const createClient = (Ctor, region, credentials) =>
    new Ctor({ region, ...(credentials ? { credentials } : {}) });

const average = (datapoints) =>
    datapoints.length
        ? datapoints.reduce((s, d) => s + d.Average, 0) / datapoints.length
        : null;

const sortByTime = (datapoints) =>
    [...(datapoints ?? [])].sort((a, b) => +a.Timestamp - +b.Timestamp);

async function fetchLambdaTelemetry({ identifier, region, windowSeconds, credentials }) {
    const cw     = createClient(CloudWatchClient, region, credentials);
    const lambda = createClient(LambdaClient,     region, credentials);
    const period = clamp(windowSeconds, MIN_PERIOD_S, MAX_PERIOD_S);
    const endTime   = new Date();
    const startTime = new Date(endTime.getTime() - windowSeconds * 1000);

    const lambdaMetric = (MetricName, Statistics, Unit) => cw.send(new GetMetricStatisticsCommand({
        Namespace:  'AWS/Lambda',
        MetricName,
        Dimensions: [{ Name: 'FunctionName', Value: identifier }],
        StartTime: startTime, EndTime: endTime,
        Period: period, Statistics, Unit,
    }));

    const [cfg, durationResp, invocationsResp] = await Promise.all([
        lambda.send(new GetFunctionConfigurationCommand({ FunctionName: identifier })),
        lambdaMetric('Duration',    [STATISTIC_AVG], 'Milliseconds'),
        lambdaMetric('Invocations', ['Sum'],          'Count'),
    ]);

    const durationDp = sortByTime(durationResp.Datapoints);
    const avgDuration = average(durationDp) ?? 0;
    const invocations = (invocationsResp.Datapoints ?? []).reduce((s, d) => s + (d.Sum ?? 0), 0);

    return {
        type:         'lambda',
        durationMs:   Math.round(avgDuration),
        cpuPercent:   LAMBDA_DEFAULT_CPU_PERCENT,
        memorySizeMB: cfg.MemorySize ?? null,
        meta: {
            resourceType:  'lambda',
            functionName:  identifier,
            runtime:       cfg.Runtime       ?? null,
            architectures: cfg.Architectures ?? null,
            region, windowSeconds,
            invocations,
            sampleCount: durationDp.length,
            methodology: 'CCF Lambda: avg AWS/Lambda Duration over window',
        },
    };
}

async function fetchEc2Telemetry({ identifier, region, windowSeconds, credentials }) {
    const cw = createClient(CloudWatchClient, region, credentials);
    const period = clamp(windowSeconds, MIN_PERIOD_S, MAX_PERIOD_S);
    const endTime   = new Date();
    const startTime = new Date(endTime.getTime() - windowSeconds * 1000);

    const ec2Metric = (Namespace, MetricName, Statistics, Unit) => cw.send(new GetMetricStatisticsCommand({
        Namespace, MetricName,
        Dimensions: [{ Name: 'InstanceId', Value: identifier }],
        StartTime: startTime, EndTime: endTime,
        Period: period, Statistics, Unit,
    }));

    const [cpuResp, memResp, netResp] = await Promise.all([
        ec2Metric('AWS/EC2',  'CPUUtilization',   [STATISTIC_AVG], 'Percent'),
        ec2Metric('CWAgent',  'mem_used_percent', [STATISTIC_AVG], undefined).catch(() => null),
        ec2Metric('AWS/EC2',  'NetworkOut',       ['Sum'],          'Bytes').catch(() => null),
    ]);

    const cpuDp = sortByTime(cpuResp.Datapoints);
    const memDp = sortByTime(memResp?.Datapoints);
    const netSum = (netResp?.Datapoints ?? []).reduce((s, d) => s + (d.Sum ?? 0), 0);

    return {
        type:          'ec2',
        durationMs:    windowSeconds * 1000,
        cpuPercent:    average(cpuDp) ?? undefined,
        memoryPercent: average(memDp) ?? undefined,
        networkBytes:  netSum || undefined,
        meta: {
            resourceType:   'ec2',
            instanceId:     identifier,
            region, windowSeconds,
            cpuSampleCount: cpuDp.length,
            memSampleCount: memDp.length,
            methodology:    'CCF EC2: workload-window with CPUUtilization (and CWAgent memory when available)',
        },
    };
}

/**
 * ECS service telemetry. The `identifier` is `"clusterName/serviceName"`
 * (the same shape AWS uses for service ARNs after the cluster/). This works
 * for both Fargate and EC2 launch types because all reads go through
 * CloudWatch metric dimensions, not container introspection.
 */
async function fetchEcsTelemetry({ identifier, region, windowSeconds, credentials }) {
    const [clusterName, serviceName] = String(identifier).split('/').map(s => s?.trim());
    if (!clusterName || !serviceName) {
        throw new Error(`ECS identifier must be "clusterName/serviceName" (got "${identifier}")`);
    }

    const cw  = createClient(CloudWatchClient, region, credentials);
    const ecs = createClient(ECSClient,        region, credentials);
    const period = clamp(windowSeconds, MIN_PERIOD_S, MAX_PERIOD_S);
    const endTime   = new Date();
    const startTime = new Date(endTime.getTime() - windowSeconds * 1000);

    const dims = [
        { Name: 'ClusterName', Value: clusterName },
        { Name: 'ServiceName', Value: serviceName },
    ];

    const ecsMetric = (Namespace, MetricName, Statistics, Unit) => cw.send(new GetMetricStatisticsCommand({
        Namespace, MetricName, Dimensions: dims,
        StartTime: startTime, EndTime: endTime,
        Period: period, Statistics, Unit,
    }));

    const [cpuResp, memResp, netRxResp, netTxResp, svcResp] = await Promise.all([
        ecsMetric('AWS/ECS',                  'CPUUtilization',    [STATISTIC_AVG], 'Percent'),
        ecsMetric('AWS/ECS',                  'MemoryUtilization', [STATISTIC_AVG], 'Percent').catch(() => null),
        // ContainerInsights provides per-task network counters when enabled.
        // Falls back to null when CI is off.
        ecsMetric('ECS/ContainerInsights',    'NetworkRxBytes',    ['Sum'],          'Bytes').catch(() => null),
        ecsMetric('ECS/ContainerInsights',    'NetworkTxBytes',    ['Sum'],          'Bytes').catch(() => null),
        ecs.send(new DescribeServicesCommand({ cluster: clusterName, services: [serviceName] })).catch(() => null),
    ]);

    const cpuDp = sortByTime(cpuResp.Datapoints);
    const memDp = sortByTime(memResp?.Datapoints);
    const rxSum = (netRxResp?.Datapoints ?? []).reduce((s, d) => s + (d.Sum ?? 0), 0);
    const txSum = (netTxResp?.Datapoints ?? []).reduce((s, d) => s + (d.Sum ?? 0), 0);

    const service = svcResp?.services?.[0];
    let cpuPerTask, memoryPerTaskMB, launchType, taskDefinitionArn;
    if (service) {
        launchType        = service.launchType ?? null;
        taskDefinitionArn = service.taskDefinition ?? null;
        if (taskDefinitionArn) {
            try {
                const tdResp = await ecs.send(new DescribeTaskDefinitionCommand({ taskDefinition: taskDefinitionArn }));
                const td = tdResp.taskDefinition ?? {};
                // Task-level CPU/memory (Fargate) is in `cpu` / `memory` as
                // strings: "256" CPU units = 0.25 vCPU, "512" memory = 512 MB.
                if (td.cpu)    cpuPerTask       = Number(td.cpu) / 1024;       // vCPU
                if (td.memory) memoryPerTaskMB  = Number(td.memory);
            } catch { /* RBAC may forbid DescribeTaskDefinition */ }
        }
    }

    return {
        type:          'ecs',
        durationMs:    windowSeconds * 1000,
        cpuPercent:    average(cpuDp) ?? undefined,
        memoryPercent: average(memDp) ?? undefined,
        networkBytes:  (rxSum + txSum) || undefined,
        meta: {
            resourceType:   'ecs',
            clusterName, serviceName,
            launchType, taskDefinitionArn,
            cpuPerTaskVCpu:    cpuPerTask,
            memoryPerTaskMB,
            desiredCount: service?.desiredCount ?? null,
            runningCount: service?.runningCount ?? null,
            region, windowSeconds,
            cpuSampleCount: cpuDp.length,
            memSampleCount: memDp.length,
            methodology:    'CCF ECS: workload-window CPU/Memory utilisation per service',
        },
    };
}

async function fetchAwsTelemetry({ type, identifier, region, windowSeconds, credentials }) {
    if (!identifier) throw new Error('AWS telemetry requires an identifier');
    if (!region)     throw new Error('AWS telemetry requires a region');
    if (!windowSeconds || windowSeconds < MIN_PERIOD_S) throw new Error(`windowSeconds must be ≥ ${MIN_PERIOD_S}`);

    if (type === 'lambda') return fetchLambdaTelemetry({ identifier, region, windowSeconds, credentials });
    if (type === 'ec2')    return fetchEc2Telemetry   ({ identifier, region, windowSeconds, credentials });
    if (type === 'ecs')    return fetchEcsTelemetry   ({ identifier, region, windowSeconds, credentials });
    throw new Error(`Unsupported AWS resource type: "${type}" (expected lambda, ec2, or ecs)`);
}

module.exports = { fetchAwsTelemetry, fetchLambdaTelemetry, fetchEc2Telemetry, fetchEcsTelemetry };
