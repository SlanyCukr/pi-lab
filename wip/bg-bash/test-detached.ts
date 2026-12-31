// Run: node test-detached.ts
import { detachedNotice } from "./detached.ts";
let fail = 0;
const ok = (c: boolean, m: string) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fail++; };
const bg1 = [{ id: "bg1", command: "msa2 'tail -F queue.done | awk \"!/ JOB /\"'" }];
const say = (c: string, m = bg1) => detachedNotice(c, m);
const look = "cat > /tmp/r3.sh <<'EOF'\ncd ~/x\nsystemd-run --user -q --collect --unit look3 -E PATH=/usr/bin $HOME/look3.sh; sleep 8; systemctl --user is-active look3\nEOF\ntimeout 40 msa2 'bash -s' < /tmp/r3.sh";
ok(say(look).startsWith("(look3: detached") && say(look).includes("awk \"!/ JOB /\"") && say(look).includes("is-active -q look3;"), "a unit in a heredoc: named, with the whole filter");
ok(say(look, []).includes("Nothing wakes you"), "no monitor");
ok(/^\(a, pipe-\$t: /.test(say("systemd-run --user --unit=a x\nsystemd-run --user --unit pipe-$t y; systemd-run --unit a z")), "two units, each once");
ok(["ls", "systemctl --user stop look3", "systemd-run --user --scope -q nice pi -p", "systemd-run --user --wait --unit a x", "systemd-run --user --unit guard -p Restart=always x"].every((c) => say(c) === ""), "no start, a scope, a call that waits, a service that stays: nothing");
process.exit(fail);
