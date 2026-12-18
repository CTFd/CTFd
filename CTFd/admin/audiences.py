from flask import render_template, request
from sqlalchemy.orm import joinedload, selectinload

from CTFd.admin import admin
from CTFd.models import AudienceMembers, Audiences, Modules
from CTFd.utils.decorators import admins_only


@admin.route("/admin/audiences")
@admins_only
def audiences_listing():
    q = request.args.get("q")
    field = request.args.get("field")
    filters = []
    if q and field and Audiences.__mapper__.has_property(field):
        filters.append(getattr(Audiences, field).like("%{}%".format(q)))

    audiences = Audiences.query.filter(*filters).order_by(Audiences.id.asc()).all()
    return render_template(
        "admin/audiences/audiences.html", audiences=audiences, q=q, field=field
    )


@admin.route("/admin/audiences/new")
@admins_only
def audiences_new():
    return render_template("admin/audiences/new.html")


@admin.route("/admin/audiences/<int:audience_id>")
@admins_only
def audiences_detail(audience_id):
    audience = (
        Audiences.query.filter_by(id=audience_id)
        .options(
            selectinload(Audiences.members).options(
                joinedload(AudienceMembers.user), joinedload(AudienceMembers.team)
            )
        )
        .first_or_404()
    )
    modules = Modules.query.order_by(Modules.name.asc()).all()
    return render_template(
        "admin/audiences/audience.html",
        audience=audience,
        modules=modules,
    )
