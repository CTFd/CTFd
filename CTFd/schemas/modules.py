from CTFd.models import Challenges, ModuleAudienceAccess, Modules, ma


class ModuleSchema(ma.ModelSchema):
    class Meta:
        model = Modules
        include_fk = True
        dump_only = ("id",)

    views = {"user": ["id", "name"]}

    def __init__(self, view=None, *args, **kwargs):
        if view:
            kwargs["only"] = self.views[view]
        super(ModuleSchema, self).__init__(*args, **kwargs)


class ModuleChallengeSchema(ma.ModelSchema):
    class Meta:
        model = Challenges
        fields = ("id", "name", "category")
        dump_only = ("id",)


class ModuleAudienceAccessSchema(ma.ModelSchema):
    class Meta:
        model = ModuleAudienceAccess
        include_fk = True
        dump_only = ("id",)
        exclude = ("module", "audience")
