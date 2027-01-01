import os

from slugify import slugify
from waymaker import DatabaseError, Response, WaymakerError

from lib.greet import greet


async def run(request, ctx, body):
    do = body.get("do")
    if do == "names":
        wanted = ("SAMPLE_VARIABLE", "SAMPLE_KEPT")
        # Names only, never values.
        platform = sorted(n for n in {*ctx.env, *os.environ} if n.startswith("WAYMAKER_"))
        return {"set": [n for n in wanted if n in ctx.env], "platform_names_visible": platform}
    if do == "packages":
        from pydantic import BaseModel

        class Lead(BaseModel):
            name: str
            visits: int

        return {"slug": slugify("Agent Test: Python!"), "lead": Lead(name="sample", visits="3").model_dump()}
    if do == "postgres":
        q = ctx.postgres.query
        await q("create table if not exists sample_py (id serial primary key, note text not null, price numeric, tags jsonb, ok boolean)")
        written = await q("insert into sample_py (note, price, tags, ok) values ($1, $2, $3, $4) returning id", [body.get("note"), "12.50", '["a","b"]', True])
        return (await q("select id, note, price, tags, ok from sample_py where id = $1", [written[0]["id"]]))[0]
    if do == "address":
        # Yes or no only: can the database's address be seen on the object, in a log line, or in the variables?
        seen = lambda text: "postgres://" in text or "postgresql://" in text
        pg = ctx.postgres
        return {"on_object": seen(repr(getattr(pg, "__dict__", {}))), "in_repr": seen(repr(pg) + str(pg)), "in_ctx": seen(repr(getattr(ctx, "__dict__", {}))), "in_env": seen(repr(dict(ctx.env)) + repr(dict(os.environ)))}
    if do == "bad-query":
        return await ctx.postgres.query("select * from no_such_table")
    if do == "table":
        return await ctx.tables.query("sample_not_granted", {"limit": 1})
    if do == "edge":
        return await ctx.ai.edge.structured(prompt="The company is called Sample Pty Ltd. Return its name.", schema={"company": "string"})
    return greet(body.get("name", "world"))


async def handler(request, ctx):
    # A scheduled run has no body.
    body = {} if request.headers.get("X-Trigger") == "cron" else await request.json()
    if body.get("do") == "throw":
        raise RuntimeError("sample failure")
    if body.get("do") == "response":
        return Response("Created", status=201, headers={"X-Lead": "42"})
    try:
        result = await run(request, ctx, body)
    except WaymakerError as error:
        return {"ok": False, "kind": type(error).__name__, "error": str(error), "status": error.status, "code": getattr(error, "code", None)}
    except DatabaseError as error:
        return {"ok": False, "kind": "DatabaseError", "error": str(error), "code": error.code}
    return {"ok": True, "result": result, "has_id": bool(ctx.request.id), "saw_key": request.headers.get("X-API-Key") is not None, "trigger": request.headers.get("X-Trigger")}
