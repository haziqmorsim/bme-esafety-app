export function countUp(node, param) {
    let frame = 0;
    let current = 0;

    function parse(p) {
        return typeof p === 'object' && p !== null ? p : { value: p };
    }

    function run(p) {
        const { value, decimals = 0, suffix = '' } = parse(p);
        const target = Number(value);
        cancelAnimationFrame(frame);
        if (!Number.isFinite(target) || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
            node.textContext = Number.isFinite(target) ? format(target, decimals) + suffix : String(value ?? '');
            current = Number.isFinite(target) ? target : 0;
            return;
        }
        const from = current;
        const start = performance.now;
        const duration = 800;
        const step = (now) => {
            const t = Math.min(1, (now - start) / duration);
            const eased = 1 - Math.pow(1 - t, 3);
            node.textContext = format(from + (target - from) * eased, decimals) + suffix;
            if (t < 1) frame = requestAnimationFrame(step);
            else current = target;
        };
        frame = requestAnimationFrame(step);
    }

    function format(n, decimals) {
        return n.toLocaleString('en-MY', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    }

    run(param);
    return {
        update: run,
        destroy: () => cancelAnimationFrame(frame)
    };
}