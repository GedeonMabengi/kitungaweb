<?php
// app/Http/Controllers/CashRegisterController.php

namespace App\Http\Controllers;

use App\Models\CashInput;
use App\Models\CashOutput;
use App\Models\CashRegister;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class CashRegisterController extends Controller
{
    public function __construct()
    {
        $this->middleware('permission:cash.view')->only(['index', 'show']);
        $this->middleware('permission:cash.open')->only(['open']);
        $this->middleware('permission:cash.close')->only(['close']);
        $this->middleware('permission:cash.input')->only(['addInput']);
        $this->middleware('permission:cash.output')->only(['addOutput']);
    }

    public function index(Request $request): Response
    {
        $user = auth()->user();

        $registers = CashRegister::query()
            ->with('user')
            ->when(config('duo.enabled') && $user->isSeller(), fn($q) => $q->where('user_id', $user->id))
            ->when($request->status, function ($query, $status) {
                $query->where('status', $status);
            })
            ->when($request->start_date && $request->end_date, function ($query) use ($request) {
                $query->whereBetween('date', [$request->start_date, $request->end_date]);
            })
            ->when($request->user_id, function ($query, $userId) {
                $query->forUser($userId);
            })
            ->latest('date')
            ->paginate(20)
            ->withQueryString();

        return Inertia::render('Cash/Index', [
            'registers' => $registers,
            'filters' => $request->only(['status', 'start_date', 'end_date', 'user_id']),
            'canViewAll' => $user->can('cash.view_all'),
        ]);
    }

    public function dashboard(): Response
    {
        $user = auth()->user();
        $openRegister = $user->getOpenCashRegister();
        $previousClosedRegister = $user->getPreviousClosedCashRegister();

        if (config('duo.enabled')) {
            $own = CashRegister::forUser($user->id)->forOrganization($user->organization_id);
            $pending = (clone $own)->open()->oldest('date')->first();
            return Inertia::render('Cash/Counter', [
                'register' => $pending?->load(['inputs.user:id,name','outputs.user:id,name','user:id,name']),
                'previous' => $previousClosedRegister,
                'alreadyClosed' => (clone $own)->closed()->whereDate('date', today())->exists(),
                'priorDay' => $pending && !$pending->date->isToday(),
            ]);
        }

        return Inertia::render('Cash/Dashboard', [
            'openRegister' => $openRegister?->load(['inputs.sale.user', 'outputs.user', 'user']),
            'hasOpenRegister' => $openRegister !== null,
            'todayStats' => $openRegister ? [
                'opening_balance' => $openRegister->opening_balance,
                'total_input' => $openRegister->total_input,
                'total_output' => $openRegister->total_output,
                'current_balance' => $openRegister->current_balance,
            ] : null,
            'previousClosedRegister' => $previousClosedRegister ? [
                'id' => $previousClosedRegister->id,
                'date' => $previousClosedRegister->date?->toDateString(),
                'actual_usd'=>$previousClosedRegister->actual_usd,
                'actual_balance' => $previousClosedRegister->actual_balance,
                'difference' => $previousClosedRegister->difference,
                'closed_at' => $previousClosedRegister->closed_at?->toIso8601String(),
            ] : null,
        ]);
    }

    public function open(Request $request): RedirectResponse
    {
        $user = auth()->user();

        if (config('duo.enabled') && CashRegister::where('user_id', $user->id)->whereDate('date', today())->exists()) {
            return back()->with('error', 'Une seule ouverture est possible par utilisateur et par jour.');
        }

        if ($user->getOpenCashRegister() || (config('duo.enabled') && CashRegister::forUser($user->id)->open()->exists())) {
            return back()->with('error', 'Clôturez votre caisse ouverte avant de continuer.');
        }

        $validated = $request->validate([
            'opening_usd'=>['sometimes','regex:/^\d{1,13}(\.\d{1,2})?$/D'],
            'opening_balance'=>['required','regex:/^\d{1,13}(\.\d{1,2})?$/D'],
            'notes' => 'nullable|string|max:1000',
        ]);

        \Illuminate\Support\Facades\DB::transaction(function () use ($user,$validated) {
            if (config('duo.enabled')) {
                $active=\App\Models\User::whereKey($user->id)->where('is_active',true)->lockForUpdate()->first();
                abort_unless($active,403);
                if (CashRegister::forUser($user->id)->where(fn($q)=>$q->whereDate('date',today())->orWhere('status',CashRegister::STATUS_OPEN))->exists()) {
                    throw \Illuminate\Validation\ValidationException::withMessages(['opening_balance'=>'Une caisse existe déjà pour ce compte.']);
                }
            }
            CashRegister::create([
            ...(config('duo.enabled')?['opening_usd'=>$validated['opening_usd']??0,'balance_usd'=>$validated['opening_usd']??0]:[]),
            'organization_id' => $user->organization_id,
            'user_id' => $user->id,
            'date' => today(),
            'opening_balance' => $validated['opening_balance'],
            'expected_balance' => $validated['opening_balance'],
            'status' => CashRegister::STATUS_OPEN,
            'opened_at' => now(),
            'opening_notes' => $validated['notes'] ?? null,
            ]);
        },3);

        return redirect()->route('cash.dashboard')
            ->with('success', 'Caisse ouverte avec succes.');
    }

    public function close(Request $request, CashRegister $cashRegister): RedirectResponse
    {
        $this->ensureSameOrganization($cashRegister);

        if (! $cashRegister->is_open) {
            return back()->with('error', 'Cette caisse est deja fermee.');
        }

        $validated = $request->validate([
            'actual_usd'=>[config('duo.enabled')?'required':'sometimes','regex:/^\d{1,13}(\.\d{1,2})?$/D'],
            'actual_balance'=>['required','regex:/^\d{1,13}(\.\d{1,2})?$/D'],
            'notes' => 'nullable|string|max:1000',
        ]);

        $this->authorizeMutation($cashRegister,$validated,true);
        \Illuminate\Support\Facades\DB::transaction(function () use ($cashRegister, $validated) {
            $locked = CashRegister::lockForUpdate()->findOrFail($cashRegister->id);
            abort_unless($locked->is_open, 409);
            $locked->recalculate();
            if (config('duo.enabled') &&
                (bccomp((string)$validated['actual_balance'],$locked->expected_balance,2)!==0 ||
                 bccomp((string)$validated['actual_usd'],(string)$locked->balance_usd,2)!==0) &&
                mb_strlen(trim($validated['notes']??''))<3) {
                throw \Illuminate\Validation\ValidationException::withMessages(['notes'=>'Justifiez tout écart de caisse.']);
            }
            $locked->close((string)$validated['actual_balance'], $validated['notes'] ?? null);
            if(config('duo.enabled')){
                $locked->closed_by=auth()->id();
                $locked->actual_usd=$validated['actual_usd'];
                $locked->difference_usd=bcsub($locked->actual_usd,$locked->balance_usd,2);
                $locked->difference=bcsub($validated['actual_balance'],$locked->expected_balance,2);
                $locked->save();
            }
        });

        return redirect()->route('cash.index')
            ->with('success', 'Caisse cloturee avec succes.');
    }

    public function show(CashRegister $cashRegister): Response
    {
        $this->ensureSameOrganization($cashRegister);

        return Inertia::render('Cash/Show', [
            'canIntervene'=>auth()->user()->isOrganizationOwner() && (int)auth()->id() !== (int)$cashRegister->user_id,
            'register' => $cashRegister->load(['user:id,name', 'closer:id,name', 'inputs.user:id,name', 'outputs.user:id,name']),
        ]);
    }

    public function addInput(Request $request, CashRegister $cashRegister): RedirectResponse
    {
        $this->ensureSameOrganization($cashRegister);

        if (! $cashRegister->is_open) {
            return back()->with('error', 'Cette caisse est fermee.');
        }

        $validated = $request->validate([
            'amount'=>['required','numeric','min:0.01','regex:/^\d{1,13}(\.\d{1,2})?$/D'],
            'currency'=>'sometimes|in:CDF,USD',
            'source' => 'required|in:DEPOSIT,REFUND,OTHER',
            'reference' => 'nullable|string|max:255',
            'notes' => 'nullable|string|max:1000',
        ]);

        $this->authorizeMutation($cashRegister,$validated);
        \Illuminate\Support\Facades\DB::transaction(function() use ($validated,$cashRegister){
            $locked=CashRegister::lockForUpdate()->findOrFail($cashRegister->id);
            abort_unless($locked->is_open,409);
            $usd=config('duo.enabled') && ($validated['currency']??'CDF')==='USD';
            if (config('duo.enabled')) $locked->assertMovement($usd?'0':(string)$validated['amount'],$usd?(string)$validated['amount']:'0',true);
            CashInput::create([
                'cash_register_id' => $cashRegister->id,
                'user_id' => auth()->id(),
                'amount'=>$usd?0:$validated['amount'],
                ...(config('duo.enabled')?['amount_usd'=>$usd?$validated['amount']:0]:[]),
                'source' => $validated['source'],
                'reference' => $validated['reference'] ?? null,
                'notes' => $validated['notes'] ?? null,
            ]);
        });

        return back()->with('success', 'Entree de caisse enregistree.');
    }

    public function addOutput(Request $request, CashRegister $cashRegister): RedirectResponse
    {
        $this->ensureSameOrganization($cashRegister);

        if (! $cashRegister->is_open) {
            return back()->with('error', 'Cette caisse est fermee.');
        }

        $validated = $request->validate([
            'amount'=>['required','numeric','min:0.01','regex:/^\d{1,13}(\.\d{1,2})?$/D'],
            'currency'=>'sometimes|in:CDF,USD',
            'reason' => 'required|string|max:255',
            'beneficiary' => 'nullable|string|max:255',
            'reference' => 'nullable|string|max:255',
            'notes' => 'nullable|string|max:1000',
        ]);

        $this->authorizeMutation($cashRegister,$validated);
        \Illuminate\Support\Facades\DB::transaction(function() use ($validated,$cashRegister){
            $locked=CashRegister::lockForUpdate()->findOrFail($cashRegister->id);
            abort_unless($locked->is_open,409);
            $usd=config('duo.enabled') && ($validated['currency']??'CDF')==='USD';
            $available=$usd?$locked->balance_usd:$locked->expected_balance;
            if (bccomp((string)$validated['amount'],(string)$available,2)>0)
                throw \Illuminate\Validation\ValidationException::withMessages(['amount'=>'Solde insuffisant dans cette devise.']);
            if (config('duo.enabled')) $locked->assertMovement($usd?'0':(string)$validated['amount'],$usd?(string)$validated['amount']:'0',false);
            CashOutput::create([
                'cash_register_id' => $cashRegister->id,
                'user_id' => auth()->id(),
                'amount'=>$usd?0:$validated['amount'],
                ...(config('duo.enabled')?['amount_usd'=>$usd?$validated['amount']:0]:[]),
                'reason' => $validated['reason'],
                'beneficiary' => $validated['beneficiary'] ?? null,
                'reference' => $validated['reference'] ?? null,
                'notes' => $validated['notes'] ?? null,
            ]);
        });

        return back()->with('success', 'Sortie de caisse enregistree.');
    }

    private function authorizeMutation(CashRegister $register,array $data,bool $closing=false): void
    {
        if (!config('duo.enabled')) return;
        if (!$closing && !$register->date->isToday()) {
            throw \Illuminate\Validation\ValidationException::withMessages(['amount'=>'Clôturez d’abord la caisse de la journée précédente.']);
        }
        if ((int)$register->user_id !== (int)auth()->id()) {
            abort_unless(auth()->user()->isOrganizationOwner(),403);
            if (mb_strlen(trim($data['notes']??''))<3)
                throw \Illuminate\Validation\ValidationException::withMessages(['notes'=>'Intervention sur une autre caisse : justification obligatoire du propriétaire.']);
        }
    }

    private function ensureSameOrganization(CashRegister $cashRegister): void
    {
        if (config('duo.enabled') && auth()->user()->isSeller()) {
            abort_unless((int)$cashRegister->user_id === (int)auth()->id(), 403);
        }
        abort_if((int) $cashRegister->organization_id !== (int) auth()->user()->organization_id, 403);
    }
}

