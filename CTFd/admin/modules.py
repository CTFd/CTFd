from flask import render_template, request

from CTFd.admin import admin
from CTFd.models import Audiences, Challenges, Modules
from CTFd.utils.decorators import admins_only


@admin.route("/admin/modules")
@admins_only
def modules_listing():
    q = request.args.get("q")
    field = request.args.get("field")
    filters = []
    if q and field and Modules.__mapper__.has_property(field):
        filters.append(getattr(Modules, field).like("%{}%".format(q)))

    modules = Modules.query.filter(*filters).order_by(Modules.id.asc()).all()
    return render_template(
        "admin/modules/modules.html", modules=modules, q=q, field=field
    )


@admin.route("/admin/modules/new")
@admins_only
def modules_new():
    return render_template("admin/modules/new.html")


@admin.route("/admin/modules/<int:module_id>")
@admins_only
def modules_detail(module_id):
    module = Modules.query.filter_by(id=module_id).first_or_404()

    audiences = Audiences.query.order_by(Audiences.name.asc()).all()

    challenges = Challenges.query.order_by(
        Challenges.category.asc(), Challenges.name.asc()
    ).all()
    challenges.sort(key=lambda c: c not in module.challenges)

    return render_template(
        "admin/modules/module.html",
        module=module,
        audiences=audiences,
        challenges=challenges,
    )
