<?php
namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Inertia\Inertia;

final class EquipeController extends Controller
{
    private function owner(Request $request): User
    {
        $u=$request->user();
        abort_unless(config('duo.enabled') && $u->isAdmin() && $u->isOrganizationOwner() && $u->is_active,403);
        return $u;
    }

    public function index(Request $request)
    {
        $owner=$this->owner($request);
        return Inertia::render('Equipe',[
            'rate'=>$owner->organization->usd_rate,
            'identity'=>['name'=>$owner->organization->name, ...($owner->organization->invoice_identity??[])],
            'members'=>User::where('organization_id',$owner->organization_id)->with('roles')->orderBy('id')->get()
                ->map(fn($u)=>['id'=>$u->id,'name'=>$u->name,'email'=>$u->email,'active'=>$u->is_active,
                    'profile'=>$u->isOrganizationOwner()?'Propriétaire':($u->isSeller()?'Vendeur':'Admin métier'),
                    'owner'=>$u->isOrganizationOwner()])
        ]);
    }

    public function store(Request $request)
    {
        $owner=$this->owner($request);
        $request->merge(['email'=>strtolower(trim($request->string('email')->toString()))]);
        $d=$request->validate(['name'=>'required|string|max:100','email'=>'required|email|max:254|unique:users,email',
            'role'=>'required|in:admin,vendeur','password'=>['required','string','confirmed','min:16','max:64',
            function($key,$value,$fail){ if(strlen($value)>64 || trim($value)!==$value) $fail('64 octets maximum, sans espaces aux extrémités.'); }]]);
        DB::transaction(function() use($owner,$d){
            $u=User::create(['organization_id'=>$owner->organization_id,'name'=>$d['name'],'email'=>$d['email'],
                'password'=>Hash::make($d['password']),'is_active'=>true]);
            $u->assignRole($d['role']);
        });
        return redirect('/equipe')->with('success','Compte ajouté.');
    }

    public function rate(Request $request)
    {
        $owner=$this->owner($request);
        $d=$request->validate(['rate'=>['required','numeric','min:1','regex:/^\d{1,9}(\.\d{1,6})?$/D']]);
        $org=$owner->organization;
        $org->usd_rate=$d['rate'];
        $org->save();
        return redirect('/equipe')->with('success','Taux enregistré.');
    }

    public function identity(Request $request)
    {
        $owner=$this->owner($request);
        $d=$request->validate(['name'=>'required|string|max:150','activity'=>'nullable|string|max:150',
            'rccm'=>'nullable|string|max:100','idnat'=>'nullable|string|max:100','nif'=>'nullable|string|max:100',
            'address'=>'nullable|string|max:255','phone'=>'nullable|string|max:60']);
        $org=$owner->organization;
        $name=$d['name']; unset($d['name']);
        $org->forceFill(['name'=>$name,'invoice_identity'=>$d])->save();
        return redirect('/equipe')->with('success','Identité enregistrée pour les prochaines ventes.');
    }

    public function status(Request $request,User $member)
    {
        $owner=$this->owner($request);
        abort_unless($owner->organization_id===$member->organization_id && !$member->isOrganizationOwner(),403);
        $request->validate(['active'=>'required|boolean']);
        DB::transaction(function() use($request,$member){
            $member->is_active=$request->boolean('active');
            $member->save();
            if(!$member->is_active) {
                $member->setRememberToken(null);
                $member->save();
                DB::table('sessions')->where('user_id',$member->id)->delete();
            }
        });
        return redirect('/equipe');
    }
}
